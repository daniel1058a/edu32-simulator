/**
 * Ensamblador EDU-32 de dos pasadas.
 *
 * Reglas de arquitectura:
 * - No importa React ni usa APIs del DOM.
 * - Todos los opcodes, formatos y expansiones se obtienen de ./isa.
 * - assemble() nunca lanza: devuelve un resultado discriminado con errores.
 *
 * Normativa: docs/ISA.md §5, §6 y §10.
 */

import {
  CODE_START,
  DATA_START,
  IMM18_MAX,
  IMM18_MIN,
  INSTRUCTIONS,
  INSTRUCTION_BY_MNEMONIC,
  MAX_CODE_WORDS,
  MAX_DATA_BYTES,
  OFFSET26_MAX,
  OFFSET26_MIN,
  PSEUDO_BY_MNEMONIC,
  WORD_SIZE,
  encodeI,
  encodeJ,
  encodeR,
  type InstructionSpec,
  type OperandSpec,
  type PseudoInstructionSpec,
} from './isa';

export type AssemblerErrorCode =
  | 'SYNTAX_ERROR'
  | 'UNKNOWN_MNEMONIC'
  | 'INVALID_REGISTER'
  | 'UNDEFINED_LABEL'
  | 'DUPLICATE_LABEL'
  | 'IMM_OUT_OF_RANGE'
  | 'WRONG_OPERAND_COUNT'
  | 'PROGRAM_TOO_LARGE';

export interface AssemblerError {
  line: number;
  code: AssemblerErrorCode;
  message: string;
}

/** Una palabra emitida, con los datos que la UI necesita para mostrarla. */
export interface EncodedInstruction {
  address: number;
  word: number;
  line: number;
  source: string;
  /** Mnemónico real emitido (las pseudoinstrucciones se expanden). */
  mnemonic: string;
}

export interface Program {
  words: Uint32Array;
  dataBytes: Uint8Array;
  labels: Record<string, number>;
  instructions: EncodedInstruction[];
}

export type AssembleResult =
  | { ok: true; program: Program }
  | { ok: false; errors: AssemblerError[] };

type Section = 'text' | 'data';

interface Statement {
  line: number;
  source: string;
  address: number;
  wordCount: number;
  valid: boolean;
  /** Instrucción real o pseudoinstrucción (exactamente una no es null). */
  spec: InstructionSpec | null;
  pseudo: PseudoInstructionSpec | null;
  rd: number;
  rs1: number;
  rs2: number;
  /** Inmediato literal, offset de memoria u offset numérico de un salto. */
  immediate: number | null;
  /** Etiqueta de destino (saltos o LI con etiqueta). */
  labelName: string | null;
}

interface Draft {
  statements: Statement[];
  labels: Map<string, number>;
  labelLines: Map<string, number>;
  dataBytes: number[];
  errors: AssemblerError[];
  textAddress: number;
  section: Section;
}

interface EmittedWord {
  word: number;
  mnemonic: string;
}

const LABEL_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/;
const REGISTER_PATTERN = /^[Rr](\d+)$/;
const INTEGER_PATTERN =
  /^([+-]?)(0[xX][0-9a-fA-F]+|0[bB][01]+|[0-9]+)$/;
const UNSIGNED_INTEGER_PATTERN = /^(0[xX][0-9a-fA-F]+|0[bB][01]+|[0-9]+)$/;
const MEMORY_PATTERN =
  /^\[\s*([Rr]\d+)\s*(?:([+-])\s*([^\s\]]+)\s*)?\]$/;

const INT32_MIN = -2147483648;
const UINT32_MAX = 4294967295;

function addError(
  draft: Draft,
  line: number,
  code: AssemblerErrorCode,
  message: string,
): void {
  draft.errors.push({ line, code, message });
}

function stripComment(line: string): string {
  const index = line.indexOf(';');
  return index === -1 ? line : line.slice(0, index);
}

function isLabelName(text: string): boolean {
  return LABEL_PATTERN.test(text);
}

/** Acepta decimal, 0x hexadecimal y 0b binario, con signo opcional. */
function parseInteger(text: string): number | null {
  const match = INTEGER_PATTERN.exec(text.trim());
  if (!match) return null;

  const sign = match[1] === '-' ? -1 : 1;
  const body = match[2];
  let magnitude: number;

  if (body.startsWith('0x') || body.startsWith('0X')) {
    magnitude = Number.parseInt(body.slice(2), 16);
  } else if (body.startsWith('0b') || body.startsWith('0B')) {
    magnitude = Number.parseInt(body.slice(2), 2);
  } else {
    magnitude = Number.parseInt(body, 10);
  }

  if (!Number.isSafeInteger(magnitude)) return null;
  const value = sign * magnitude;
  return Number.isSafeInteger(value) ? value : null;
}

function parseRegister(text: string): number | null {
  const match = REGISTER_PATTERN.exec(text.trim());
  if (!match) return null;
  const index = Number.parseInt(match[1], 10);
  return index >= 0 && index <= 15 ? index : null;
}

function splitOperands(text: string): string[] | null {
  const operands = text.split(',').map((operand) => operand.trim());
  return operands.some((operand) => operand.length === 0) ? null : operands;
}

function inRange(value: number, min?: number, max?: number): boolean {
  if (min !== undefined && value < min) return false;
  if (max !== undefined && value > max) return false;
  return true;
}

function rangeLabel(min: number | undefined, max: number | undefined): string {
  if (min === undefined && max === undefined) return 'sin rango definido';
  return `[${min ?? '−∞'}, ${max ?? '+∞'}]`;
}

function describeOperands(operands: readonly OperandSpec[]): string {
  return operands.length === 0
    ? 'ninguno'
    : operands.map((operand) => operand.kind).join(', ');
}

function fitsSignedImm18(value: number): boolean {
  return value >= IMM18_MIN && value <= IMM18_MAX;
}

/**
 * Interpreta [rs1], [rs1 + imm] o [rs1 − imm].
 * Devuelve el código de error cuando el operando no es válido.
 */
type MemoryParse =
  | { ok: true; base: number; offset: number }
  | { ok: false; code: AssemblerErrorCode; message: string };

function parseMemory(text: string): MemoryParse {
  const match = MEMORY_PATTERN.exec(text.trim());
  if (!match) {
    return {
      ok: false,
      code: 'SYNTAX_ERROR',
      message: `Operando de memoria inválido '${text}'; se esperaba [R1], [R1 + imm] o [R1 - imm]`,
    };
  }

  const base = parseRegister(match[1]);
  if (base === null) {
    return {
      ok: false,
      code: 'INVALID_REGISTER',
      message: `Registro base inválido '${match[1]}'; se esperaba R0-R15`,
    };
  }

  if (!match[2] || !match[3]) {
    return { ok: true, base, offset: 0 };
  }

  const token = match[3];
  if (!UNSIGNED_INTEGER_PATTERN.test(token)) {
    return {
      ok: false,
      code: 'SYNTAX_ERROR',
      message: `Desplazamiento inválido '${token}' en el operando de memoria`,
    };
  }

  const magnitude = parseInteger(token);
  if (magnitude === null) {
    return {
      ok: false,
      code: 'SYNTAX_ERROR',
      message: `Desplazamiento inválido '${token}' en el operando de memoria`,
    };
  }

  return {
    ok: true,
    base,
    offset: match[2] === '-' ? -magnitude : magnitude,
  };
}

function advanceText(
  draft: Draft,
  line: number,
  wordCount: number,
): void {
  draft.textAddress += wordCount * WORD_SIZE;
  if (draft.textAddress > CODE_START + MAX_CODE_WORDS * WORD_SIZE) {
    addError(
      draft,
      line,
      'PROGRAM_TOO_LARGE',
      `El programa supera la zona de código: máximo ${MAX_CODE_WORDS} instrucciones (0x0000-0x3FFF)`,
    );
  }
}

/** Alinea los bytes de .data y comprueba que no invaden la pila. */
function canAppendData(
  draft: Draft,
  line: number,
  byteCount: number,
): boolean {
  if (draft.dataBytes.length + byteCount > MAX_DATA_BYTES) {
    addError(
      draft,
      line,
      'PROGRAM_TOO_LARGE',
      `Los datos superan la zona de datos: máximo ${MAX_DATA_BYTES} bytes (0x4000-0x7FFF)`,
    );
    return false;
  }
  return true;
}

function handleWordDirective(
  draft: Draft,
  line: number,
  operands: string[],
): void {
  if (draft.section !== 'data') {
    addError(
      draft,
      line,
      'SYNTAX_ERROR',
      "La directiva '.word' solo es válida dentro de .data",
    );
    return;
  }

  if (operands.length === 0) {
    addError(
      draft,
      line,
      'SYNTAX_ERROR',
      "'.word' requiere al menos un valor de 32 bits",
    );
    return;
  }

  for (const operand of operands) {
    const value = parseInteger(operand);
    if (value === null) {
      addError(
        draft,
        line,
        'SYNTAX_ERROR',
        `Valor inválido '${operand}' en '.word'`,
      );
      continue;
    }
    if (value < INT32_MIN || value > UINT32_MAX) {
      addError(
        draft,
        line,
        'IMM_OUT_OF_RANGE',
        `Valor ${value} fuera del rango de 32 bits en '.word'`,
      );
      continue;
    }
    if (!canAppendData(draft, line, WORD_SIZE)) continue;

    const unsigned = value >>> 0;
    draft.dataBytes.push(
      unsigned & 0xff,
      (unsigned >>> 8) & 0xff,
      (unsigned >>> 16) & 0xff,
      (unsigned >>> 24) & 0xff,
    );
  }
}

function handleSpaceDirective(
  draft: Draft,
  line: number,
  operands: string[],
): void {
  if (draft.section !== 'data') {
    addError(
      draft,
      line,
      'SYNTAX_ERROR',
      "La directiva '.space' solo es válida dentro de .data",
    );
    return;
  }

  if (operands.length !== 1) {
    addError(
      draft,
      line,
      'SYNTAX_ERROR',
      "'.space' requiere exactamente un tamaño en bytes",
    );
    return;
  }

  const size = parseInteger(operands[0]);
  if (size === null || size < 0) {
    addError(
      draft,
      line,
      'SYNTAX_ERROR',
      `Tamaño inválido '${operands[0]}' en '.space'`,
    );
    return;
  }

  if (size % WORD_SIZE !== 0) {
    addError(
      draft,
      line,
      'SYNTAX_ERROR',
      "'.space' debe reservar un múltiplo de 4 bytes",
    );
    return;
  }

  if (!canAppendData(draft, line, size)) return;
  for (let i = 0; i < size; i += 1) {
    draft.dataBytes.push(0);
  }
}

function handleDirective(
  draft: Draft,
  line: number,
  directive: string,
  operandText: string,
): void {
  const name = directive.toLowerCase();
  const operands = operandText === '' ? [] : splitOperands(operandText);

  if (name === '.text' || name === '.data') {
    if (operandText !== '') {
      addError(
        draft,
        line,
        'SYNTAX_ERROR',
        `La directiva '${directive}' no acepta operandos`,
      );
    }
    draft.section = name === '.text' ? 'text' : 'data';
    return;
  }

  if (operands === null) {
    addError(
      draft,
      line,
      'SYNTAX_ERROR',
      'Lista de operandos inválida (hay una coma vacía)',
    );
    return;
  }

  if (name === '.word') {
    handleWordDirective(draft, line, operands);
    return;
  }

  if (name === '.space') {
    handleSpaceDirective(draft, line, operands);
    return;
  }

  addError(
    draft,
    line,
    'SYNTAX_ERROR',
    `Directiva desconocida '${directive}'. Se esperaba .text, .data, .word o .space`,
  );
}

/**
 * Asigna los campos de una instrucción real leyendo los tipos de operando
 * declarados en isa.ts.
 */
function parseRealOperands(
  draft: Draft,
  line: number,
  mnemonic: string,
  spec: InstructionSpec,
  operands: string[],
  address: number,
  source: string,
): Statement {
  const statement: Statement = {
    line,
    source,
    address,
    wordCount: 1,
    valid: true,
    spec,
    pseudo: null,
    rd: 0,
    rs1: 0,
    rs2: 0,
    immediate: null,
    labelName: null,
  };

  if (operands.length !== spec.operands.length) {
    addError(
      draft,
      line,
      'WRONG_OPERAND_COUNT',
      `${mnemonic} espera ${spec.operands.length} operando(s) (${describeOperands(
        spec.operands,
      )}) y recibió ${operands.length}`,
    );
    statement.valid = false;
    return statement;
  }

  spec.operands.forEach((expected, index) => {
    const text = operands[index];

    switch (expected.kind) {
      case 'rd':
      case 'rs1':
      case 'rs2': {
        const register = parseRegister(text);
        if (register === null) {
          addError(
            draft,
            line,
            'INVALID_REGISTER',
            `Registro inválido '${text}' en ${mnemonic}; se esperaba R0-R15`,
          );
          statement.valid = false;
          return;
        }
        statement[expected.kind] = register;
        return;
      }

      case 'imm': {
        const value = parseInteger(text);
        if (value === null) {
          addError(
            draft,
            line,
            'SYNTAX_ERROR',
            `Inmediato inválido '${text}' en ${mnemonic}`,
          );
          statement.valid = false;
          return;
        }
        if (!inRange(value, expected.min, expected.max)) {
          addError(
            draft,
            line,
            'IMM_OUT_OF_RANGE',
            `Inmediato ${value} fuera de rango en ${mnemonic}: ${rangeLabel(
              expected.min,
              expected.max,
            )}`,
          );
          statement.valid = false;
          return;
        }
        statement.immediate = value;
        return;
      }

      case 'mem': {
        const memory = parseMemory(text);
        if (!memory.ok) {
          addError(draft, line, memory.code, memory.message);
          statement.valid = false;
          return;
        }
        if (!inRange(memory.offset, expected.min, expected.max)) {
          addError(
            draft,
            line,
            'IMM_OUT_OF_RANGE',
            `Desplazamiento ${memory.offset} fuera de rango en ${mnemonic}: ${rangeLabel(
              expected.min,
              expected.max,
            )}`,
          );
          statement.valid = false;
          return;
        }
        statement.rs1 = memory.base;
        statement.immediate = memory.offset;
        return;
      }

      case 'label': {
        const numericOffset = parseInteger(text);
        if (numericOffset !== null) {
          // Compatibilidad directa con los vectores de ISA.md §10: un salto
          // también acepta su offset en palabras como número literal.
          if (!inRange(numericOffset, OFFSET26_MIN, OFFSET26_MAX)) {
            addError(
              draft,
              line,
              'IMM_OUT_OF_RANGE',
              `Offset ${numericOffset} fuera de rango en ${mnemonic}: ${rangeLabel(
                OFFSET26_MIN,
                OFFSET26_MAX,
              )} palabras`,
            );
            statement.valid = false;
            return;
          }
          statement.immediate = numericOffset;
          return;
        }
        if (!isLabelName(text)) {
          addError(
            draft,
            line,
            'SYNTAX_ERROR',
            `Destino inválido '${text}' en ${mnemonic}; se esperaba una etiqueta o un offset en palabras`,
          );
          statement.valid = false;
          return;
        }
        statement.labelName = text;
        return;
      }
    }
  });

  return statement;
}

function parsePseudo(
  draft: Draft,
  line: number,
  mnemonic: string,
  pseudo: PseudoInstructionSpec,
  operands: string[],
  address: number,
  source: string,
): Statement {
  const statement: Statement = {
    line,
    source,
    address,
    wordCount: 1,
    valid: true,
    spec: null,
    pseudo,
    rd: 0,
    rs1: 0,
    rs2: 0,
    immediate: null,
    labelName: null,
  };

  if (operands.length !== pseudo.operands.length) {
    addError(
      draft,
      line,
      'WRONG_OPERAND_COUNT',
      `${mnemonic} espera ${pseudo.operands.length} operando(s) y recibió ${operands.length}`,
    );
    statement.valid = false;
    return statement;
  }

  const first = operands[0];
  const register = parseRegister(first);
  if (register === null) {
    addError(
      draft,
      line,
      'INVALID_REGISTER',
      `Registro inválido '${first}' en ${mnemonic}; se esperaba R0-R15`,
    );
    statement.valid = false;
    return statement;
  }
  statement.rd = register;

  if (pseudo.mnemonic !== 'LI') {
    return statement;
  }

  const second = operands[1];
  const value = parseInteger(second);
  if (value !== null) {
    if (value < INT32_MIN || value > UINT32_MAX) {
      addError(
        draft,
        line,
        'IMM_OUT_OF_RANGE',
        `Valor ${value} fuera del rango de 32 bits en LI`,
      );
      statement.valid = false;
      return statement;
    }
    statement.immediate = value;
    statement.wordCount = fitsSignedImm18(value) ? 1 : 2;
    return statement;
  }

  if (!isLabelName(second)) {
    addError(
      draft,
      line,
      'SYNTAX_ERROR',
      `Segundo operando inválido '${second}' en LI; se esperaba un inmediato o una etiqueta`,
    );
    statement.valid = false;
    return statement;
  }

  // Regla normativa: LI con etiqueta SIEMPRE ocupa 2 palabras.
  statement.labelName = second;
  statement.wordCount = 2;
  return statement;
}

function parseInstructionLine(
  draft: Draft,
  line: number,
  rest: string,
  source: string,
): void {
  const match = /^([A-Za-z_][A-Za-z0-9_]*)\s*(.*)$/.exec(rest);
  if (!match) {
    addError(
      draft,
      line,
      'SYNTAX_ERROR',
      `No se reconoce la instrucción '${rest}'`,
    );
    return;
  }

  const mnemonic = match[1].toUpperCase();
  const operandText = match[2].trim();
  const operands = operandText === '' ? [] : splitOperands(operandText);

  if (operands === null) {
    addError(
      draft,
      line,
      'SYNTAX_ERROR',
      'Lista de operandos inválida (hay una coma vacía)',
    );
    return;
  }

  const pseudo = PSEUDO_BY_MNEMONIC.get(mnemonic);
  if (pseudo) {
    const statement = parsePseudo(
      draft,
      line,
      mnemonic,
      pseudo,
      operands,
      draft.textAddress,
      source,
    );
    draft.statements.push(statement);
    advanceText(draft, line, statement.wordCount);
    return;
  }

  const spec = INSTRUCTION_BY_MNEMONIC.get(mnemonic);
  if (!spec) {
    addError(
      draft,
      line,
      'UNKNOWN_MNEMONIC',
      `Mnemónico desconocido '${match[1]}'`,
    );
    return;
  }

  const statement = parseRealOperands(
    draft,
    line,
    mnemonic,
    spec,
    operands,
    draft.textAddress,
    source,
  );
  draft.statements.push(statement);
  advanceText(draft, line, statement.wordCount);
}

function encodePseudo(
  draft: Draft,
  statement: Statement,
  labels: ReadonlyMap<string, number>,
): EmittedWord[] {
  const pseudo = statement.pseudo;
  if (!pseudo) return [];

  if (pseudo.mnemonic === 'INC') {
    return [
      {
        word: encodeI(
          INSTRUCTIONS.ADDI.opcode,
          statement.rd,
          statement.rd,
          1,
        ),
        mnemonic: 'ADDI',
      },
    ];
  }

  if (pseudo.mnemonic === 'DEC') {
    return [
      {
        word: encodeI(
          INSTRUCTIONS.ADDI.opcode,
          statement.rd,
          statement.rd,
          -1,
        ),
        mnemonic: 'ADDI',
      },
    ];
  }

  if (pseudo.mnemonic === 'CLR') {
    return [
      {
        word: encodeR(
          INSTRUCTIONS.MOV.opcode,
          statement.rd,
          0,
          0,
        ),
        mnemonic: 'MOV',
      },
    ];
  }

  // LI
  let literal: number;
  let alwaysTwoWords = false;

  if (statement.labelName !== null) {
    const target = labels.get(statement.labelName);
    if (target === undefined) {
      addError(
        draft,
        statement.line,
        'UNDEFINED_LABEL',
        `Etiqueta no definida '${statement.labelName}'`,
      );
      return [];
    }
    literal = target;
    alwaysTwoWords = true;
  } else {
    literal = statement.immediate ?? 0;
  }

  if (!alwaysTwoWords && fitsSignedImm18(literal)) {
    return [
      {
        word: encodeI(
          INSTRUCTIONS.ADDI.opcode,
          statement.rd,
          0,
          literal,
        ),
        mnemonic: 'ADDI',
      },
    ];
  }

  const value = literal >>> 0;

  return [
    {
      word: encodeI(
        INSTRUCTIONS.LUI.opcode,
        statement.rd,
        0,
        value >>> 14,
      ),
      mnemonic: 'LUI',
    },
    {
      word: encodeI(
        INSTRUCTIONS.ORI.opcode,
        statement.rd,
        statement.rd,
        value & 0x3fff,
      ),
      mnemonic: 'ORI',
    },
  ];
}

function encodeReal(
  draft: Draft,
  statement: Statement,
  labels: ReadonlyMap<string, number>,
): EmittedWord[] {
  const spec = statement.spec;
  if (!spec) return [];

  if (spec.format === 'R') {
    return [
      {
        word: encodeR(
          spec.opcode,
          statement.rd,
          statement.rs1,
          statement.rs2,
        ),
        mnemonic: spec.mnemonic,
      },
    ];
  }

  if (spec.format === 'I') {
    return [
      {
        word: encodeI(
          spec.opcode,
          statement.rd,
          statement.rs1,
          statement.immediate ?? 0,
        ),
        mnemonic: spec.mnemonic,
      },
    ];
  }

  // Formato J.
  if (statement.labelName === null) {
    return [
      {
        word: encodeJ(spec.opcode, statement.immediate ?? 0),
        mnemonic: spec.mnemonic,
      },
    ];
  }

  const target = labels.get(statement.labelName);
  if (target === undefined) {
    addError(
      draft,
      statement.line,
      'UNDEFINED_LABEL',
      `Etiqueta no definida '${statement.labelName}'`,
    );
    return [];
  }

  const nextPc = statement.address + WORD_SIZE;
  const offsetWords = (target - nextPc) / WORD_SIZE;
  if (!Number.isInteger(offsetWords)) {
    addError(
      draft,
      statement.line,
      'SYNTAX_ERROR',
      `La etiqueta '${statement.labelName}' no está alineada a 4 bytes`,
    );
    return [];
  }
  if (!inRange(offsetWords, OFFSET26_MIN, OFFSET26_MAX)) {
    addError(
      draft,
      statement.line,
      'IMM_OUT_OF_RANGE',
      `Distancia a '${statement.labelName}' fuera del rango de salto: ${rangeLabel(
        OFFSET26_MIN,
        OFFSET26_MAX,
      )} palabras`,
    );
    return [];
  }

  return [
    {
      word: encodeJ(spec.opcode, offsetWords),
      mnemonic: spec.mnemonic,
    },
  ];
}

/**
 * Ensambla código EDU-32.
 *
 * Primera pasada: directivas, etiquetas y tamaños (LI con etiqueta siempre 2).
 * Segunda pasada: codificación de campos leyendo la tabla de isa.ts.
 */
export function assemble(source: string): AssembleResult {
  const draft: Draft = {
    statements: [],
    labels: new Map<string, number>(),
    labelLines: new Map<string, number>(),
    dataBytes: [],
    errors: [],
    textAddress: CODE_START,
    section: 'text',
  };

  const lines = source.replace(/^\uFEFF/, '').split(/\r?\n/);

  for (let index = 0; index < lines.length; index += 1) {
    const lineNumber = index + 1;
    const withoutComment = stripComment(lines[index]);
    const trimmed = withoutComment.trim();
    if (trimmed === '') continue;

    let rest = trimmed;

    // Etiquetas: una o varias al comienzo de la línea.
    while (true) {
      const labelMatch = /^([A-Za-z_][A-Za-z0-9_]*)\s*:\s*/.exec(rest);
      if (!labelMatch) break;

      const name = labelMatch[1];
      rest = rest.slice(labelMatch[0].length);

      const address =
        draft.section === 'text'
          ? draft.textAddress
          : DATA_START + draft.dataBytes.length;

      if (draft.labels.has(name)) {
        const previousLine = draft.labelLines.get(name);
        addError(
          draft,
          lineNumber,
          'DUPLICATE_LABEL',
          `Etiqueta duplicada '${name}'${
            previousLine === undefined
              ? ''
              : ` (ya definida en la línea ${previousLine})`
          }`,
        );
      } else {
        draft.labels.set(name, address);
        draft.labelLines.set(name, lineNumber);
      }
    }

    if (rest === '') continue;

    if (rest.startsWith('.')) {
      const directiveMatch = /^(\.\S+)\s*(.*)$/.exec(rest);
      if (!directiveMatch) {
        addError(
          draft,
          lineNumber,
          'SYNTAX_ERROR',
          `Directiva inválida '${rest}'`,
        );
        continue;
      }
      handleDirective(
        draft,
        lineNumber,
        directiveMatch[1],
        directiveMatch[2].trim(),
      );
      continue;
    }

    parseInstructionLine(draft, lineNumber, rest, trimmed);
  }

  const words: number[] = [];
  const instructions: EncodedInstruction[] = [];

  for (const statement of draft.statements) {
    if (!statement.valid) continue;

    const emitted =
      statement.pseudo !== null
        ? encodePseudo(draft, statement, draft.labels)
        : encodeReal(draft, statement, draft.labels);

    for (let i = 0; i < emitted.length; i += 1) {
      const address = statement.address + i * WORD_SIZE;
      words.push(emitted[i].word);
      instructions.push({
        address,
        word: emitted[i].word,
        line: statement.line,
        source: statement.source,
        mnemonic: emitted[i].mnemonic,
      });
    }
  }

  if (draft.errors.length > 0) {
    draft.errors.sort((a, b) => a.line - b.line);
    return { ok: false, errors: draft.errors };
  }

  return {
    ok: true,
    program: {
      words: Uint32Array.from(words),
      dataBytes: Uint8Array.from(draft.dataBytes),
      labels: Object.fromEntries(draft.labels),
      instructions,
    },
  };
}
