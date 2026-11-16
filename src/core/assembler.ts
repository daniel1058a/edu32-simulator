/**
 * Ensamblador de dos pasadas (AGENTS.md §3).
 *
 * - Una instrucción por línea; cada instrucción o `.word` ocupa una palabra = 2 bytes.
 * - Comentarios con `;`, etiquetas `nombre:` (pueden compartir línea con la instrucción).
 * - Directiva `.word valor` para datos (valor numérico de 16 bits o etiqueta).
 * - Operandos: `#5` inmediato (8 bits con signo), `10` o `etiqueta` directo, `[10]` o
 *   `[etiqueta]` indirecto.
 * - Direcciones en bytes, siempre pares; el programa empieza en la dirección 0.
 *
 * Decisiones no especificadas en AGENTS.md:
 * - TODO(pregunta): los mnemónicos distinguen mayúsculas/minúsculas (solo se aceptan tal
 *   como aparecen en la tabla de §3).
 * - TODO(pregunta): solo se admiten literales decimales; no hay hexadecimal ni binario.
 * - TODO(pregunta): `#n` con etiqueta no está definido; se exige un literal numérico.
 * - TODO(pregunta): si una línea falla, se devuelven los errores de la primera pasada y no
 *   se buscan errores de la segunda (evita errores en cascada).
 */

import {
  MODE_LABEL,
  OPERAND_MASK,
  WORD_BYTES,
  WORD_MASK,
  encode,
  opcodeInfo,
  type AddressingMode,
  type OpcodeInfo,
} from './isa';

/** Códigos de error del ensamblador (§3). */
export type AssemblerErrorCode =
  | 'SYNTAX_ERROR'
  | 'UNKNOWN_MNEMONIC'
  | 'UNKNOWN_LABEL'
  | 'DUPLICATE_LABEL'
  | 'OPERAND_OUT_OF_RANGE'
  | 'PROGRAM_TOO_LARGE';

/** Error de ensamblado, siempre con la línea (1-based) donde aparece. */
export interface AssemblerError {
  line: number;
  code: AssemblerErrorCode;
  message: string;
}

/** Una palabra generada, con su origen. */
export interface ListingEntry {
  line: number;
  /** Dirección en bytes (par). */
  addr: number;
  word: number;
  /** Texto de la línea sin el comentario ni espacios sobrantes. */
  text: string;
}

/** Resultado de un ensamblado correcto. */
export interface Program {
  words: number[];
  labels: Record<string, number>;
  listing: ListingEntry[];
}

/** Cada instrucción o directiva ocupa una palabra de 16 bits = 2 bytes. */
export const BYTES_PER_WORD = WORD_BYTES;
/** Capacidad de la RAM (§3): 128 palabras, direcciones 0 a 254. */
export const MAX_PROGRAM_WORDS = 128;
/** Dirección inicial del programa. */
export const PROGRAM_START = 0;

const LABEL_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
const DECIMAL_LITERAL = /^[+-]?\d+$/;

const MIN_IMMEDIATE = -128;
const MAX_IMMEDIATE = 127;
const MIN_ADDRESS = 0;
const MAX_ADDRESS = 255;
const MIN_WORD_VALUE = -32768;
const MAX_WORD_VALUE = 65535;

/** Operando ya analizado: un valor listo o una etiqueta por resolver. */
type OperandRef =
  | { readonly kind: 'value'; readonly value: number }
  | { readonly kind: 'label'; readonly name: string };

/** Sentencia analizada en la primera pasada. */
type Item =
  | {
      readonly kind: 'instruction';
      readonly line: number;
      readonly addr: number;
      readonly text: string;
      readonly info: OpcodeInfo;
      readonly mode: AddressingMode;
      readonly operand: OperandRef;
    }
  | {
      readonly kind: 'word';
      readonly line: number;
      readonly addr: number;
      readonly text: string;
      readonly value: OperandRef;
    };

type Fail = (line: number, code: AssemblerErrorCode, message: string) => void;

/** Analiza un valor de `.word`: literal de 16 bits o etiqueta. */
function parseWordValue(text: string, line: number, fail: Fail): OperandRef | undefined {
  if (DECIMAL_LITERAL.test(text)) {
    const value = Number(text);
    if (value < MIN_WORD_VALUE || value > MAX_WORD_VALUE) {
      fail(line, 'OPERAND_OUT_OF_RANGE', `Valor fuera de rango (16 bits): ${text}`);
      return undefined;
    }
    return { kind: 'value', value: value & WORD_MASK };
  }

  if (LABEL_NAME.test(text)) return { kind: 'label', name: text };

  fail(line, 'SYNTAX_ERROR', `Valor no válido: «${text}»`);
  return undefined;
}

/** Analiza el operando de una instrucción y comprueba que su modo es válido. */
function parseOperand(
  mnemonic: string,
  operandText: string,
  info: OpcodeInfo,
  line: number,
  fail: Fail,
): { mode: AddressingMode; operand: OperandRef } | undefined {
  let mode: AddressingMode;
  if (operandText === '') mode = 'implied';
  else if (operandText.startsWith('#')) mode = 'immediate';
  else if (operandText.startsWith('[')) mode = 'indirect';
  else mode = 'direct';

  if (!info.modes.includes(mode)) {
    if (mode === 'implied') {
      fail(line, 'SYNTAX_ERROR', `«${mnemonic}» necesita un operando`);
    } else {
      fail(
        line,
        'SYNTAX_ERROR',
        `El modo ${MODE_LABEL[mode]} no es válido para «${mnemonic}»`,
      );
    }
    return undefined;
  }

  if (mode === 'implied') return { mode, operand: { kind: 'value', value: 0 } };

  if (mode === 'immediate') {
    const literal = operandText.slice(1).trim();
    if (!DECIMAL_LITERAL.test(literal)) {
      fail(line, 'SYNTAX_ERROR', `Inmediato no válido: «${operandText}»`);
      return undefined;
    }
    const value = Number(literal);
    if (value < MIN_IMMEDIATE || value > MAX_IMMEDIATE) {
      fail(
        line,
        'OPERAND_OUT_OF_RANGE',
        `Inmediato fuera de rango (8 bits con signo): ${literal}`,
      );
      return undefined;
    }
    return { mode, operand: { kind: 'value', value: value & OPERAND_MASK } };
  }

  // Directo e indirecto: la dirección (o la etiqueta que la contiene) es de 8 bits.
  let addressText = operandText;
  if (mode === 'indirect') {
    if (!operandText.endsWith(']')) {
      fail(line, 'SYNTAX_ERROR', `Dirección indirecta sin «]»: «${operandText}»`);
      return undefined;
    }
    addressText = operandText.slice(1, -1).trim();
  }

  if (addressText === '') {
    fail(line, 'SYNTAX_ERROR', `Falta la dirección en «${operandText}»`);
    return undefined;
  }

  if (DECIMAL_LITERAL.test(addressText)) {
    const value = Number(addressText);
    if (value < MIN_ADDRESS || value > MAX_ADDRESS) {
      fail(line, 'OPERAND_OUT_OF_RANGE', `Dirección fuera de rango (8 bits): ${addressText}`);
      return undefined;
    }
    return { mode, operand: { kind: 'value', value } };
  }

  if (LABEL_NAME.test(addressText)) return { mode, operand: { kind: 'label', name: addressText } };

  fail(line, 'SYNTAX_ERROR', `Operando no válido: «${operandText}»`);
  return undefined;
}

/**
 * Ensambla el código fuente.
 *
 * @returns el programa (`words`, `labels`, `listing`) o la lista de errores con su línea.
 */
export function assemble(source: string): Program | AssemblerError[] {
  const errors: AssemblerError[] = [];
  const labels: Record<string, number> = {};
  const items: Item[] = [];
  const fail: Fail = (line, code, message) => {
    errors.push({ line, code, message });
  };

  // ---- Primera pasada: etiquetas, análisis de operandos y direcciones ----
  let addr = PROGRAM_START;

  source.split(/\r?\n/).forEach((rawLine, index) => {
    const line = index + 1;
    const commentAt = rawLine.indexOf(';');
    const text = (commentAt >= 0 ? rawLine.slice(0, commentAt) : rawLine).trim();
    if (text === '') return;

    let statement = text;
    const colonAt = text.indexOf(':');
    if (colonAt >= 0) {
      const name = text.slice(0, colonAt).trim();
      statement = text.slice(colonAt + 1).trim();

      if (!LABEL_NAME.test(name)) {
        fail(line, 'SYNTAX_ERROR', `Etiqueta no válida: «${name}»`);
      } else if (Object.prototype.hasOwnProperty.call(labels, name)) {
        fail(line, 'DUPLICATE_LABEL', `Etiqueta duplicada: «${name}»`);
      } else {
        labels[name] = addr;
      }
    }

    if (statement === '') return;

    const spaceAt = statement.search(/\s/);
    const head = spaceAt < 0 ? statement : statement.slice(0, spaceAt);
    const operandText = spaceAt < 0 ? '' : statement.slice(spaceAt).trim();

    if (head.startsWith('.')) {
      if (head !== '.word') {
        fail(line, 'SYNTAX_ERROR', `Directiva desconocida: «${head}»`);
      } else if (operandText === '') {
        fail(line, 'SYNTAX_ERROR', '«.word» necesita un valor');
      } else {
        const value = parseWordValue(operandText, line, fail);
        if (value) items.push({ kind: 'word', line, addr, text, value });
      }
      addr += BYTES_PER_WORD;
      return;
    }

    const info = opcodeInfo(head);
    if (!info) {
      fail(line, 'UNKNOWN_MNEMONIC', `Mnemónico desconocido: «${head}»`);
      addr += BYTES_PER_WORD;
      return;
    }

    const parsed = parseOperand(head, operandText, info, line, fail);
    if (parsed) {
      items.push({
        kind: 'instruction',
        line,
        addr,
        text,
        info,
        mode: parsed.mode,
        operand: parsed.operand,
      });
    }
    addr += BYTES_PER_WORD;
  });

  if (errors.length > 0) return errors;

  if (items.length > MAX_PROGRAM_WORDS) {
    const culprit = items[MAX_PROGRAM_WORDS];
    return [
      {
        line: culprit ? culprit.line : 0,
        code: 'PROGRAM_TOO_LARGE',
        message: `El programa excede ${MAX_PROGRAM_WORDS} palabras (${
          MAX_PROGRAM_WORDS * BYTES_PER_WORD
        } bytes)`,
      },
    ];
  }

  // ---- Segunda pasada: resolución de etiquetas y generación de palabras ----
  const words: number[] = [];
  const listing: ListingEntry[] = [];

  const resolve = (ref: OperandRef, line: number): number | undefined => {
    if (ref.kind === 'value') return ref.value;
    if (!Object.prototype.hasOwnProperty.call(labels, ref.name)) {
      fail(line, 'UNKNOWN_LABEL', `Etiqueta no definida: «${ref.name}»`);
      return undefined;
    }
    return labels[ref.name];
  };

  for (const item of items) {
    if (item.kind === 'instruction') {
      const operand = resolve(item.operand, item.line);
      if (operand === undefined) continue;
      if (item.mode !== 'implied' && operand > MAX_ADDRESS) {
        fail(
          item.line,
          'OPERAND_OUT_OF_RANGE',
          `La etiqueta no cabe en el campo de 8 bits: ${operand}`,
        );
        continue;
      }
      const word = encode({ opcode: item.info.opcode, mode: item.mode, operand });
      words.push(word);
      listing.push({ line: item.line, addr: item.addr, word, text: item.text });
      continue;
    }

    const value = resolve(item.value, item.line);
    if (value === undefined) continue;
    words.push(value);
    listing.push({ line: item.line, addr: item.addr, word: value, text: item.text });
  }

  if (errors.length > 0) return errors;

  return { words, labels, listing };
}
