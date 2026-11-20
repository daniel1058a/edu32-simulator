/**
 * EDU-32 — Tabla de instrucciones y codificación de campos.
 *
 * Este archivo es la ÚNICA fuente de verdad de la ISA. El ensamblador, la CPU
 * y la UI deben leer opcodes, formatos, operandos y flags desde aquí.
 *
 * Normativa completa: docs/ISA.md
 */

/** Tamaño de palabra en bytes. */
export const WORD_SIZE = 4;

/** Memoria total: 64 KiB, direcciones 0x0000-0xFFFF. */
export const MEM_SIZE = 0x10000;

/** Primera dirección de la zona de código. */
export const CODE_START = 0x0000;
/** Última dirección (byte) de la zona de código. */
export const CODE_END = 0x3fff;
/** Primera dirección de la zona de datos. */
export const DATA_START = 0x4000;
/** Última dirección (byte) de la zona de datos. */
export const DATA_END = 0x7fff;
/**
 * Dirección inicial de SP (base/tope de la pila). El primer PUSH escribe en
 * STACK_BASE - 4 = 0xFFFC.
 */
export const STACK_BASE = 0x10000;
/**
 * Límite inferior de la pila: el byte más bajo al que puede llegar SP.
 * PUSH con SP - 4 < STACK_LIMIT produce STACK_OVERFLOW.
 */
export const STACK_LIMIT = 0x8000;
/** SP tras el reset (alias documental de STACK_BASE). */
export const SP_INITIAL = STACK_BASE;

/** Capacidad máxima de la zona de código, en instrucciones de 32 bits. */
export const MAX_CODE_WORDS = (CODE_END - CODE_START + 1) / WORD_SIZE;
/** Capacidad máxima de la zona de datos, en bytes. */
export const MAX_DATA_BYTES = DATA_END - DATA_START + 1;

/** Rango de imm18 con signo: -131072..131071. */
export const IMM18_MIN = -131072;
export const IMM18_MAX = 131071;
/** Rango de imm18 sin signo: 0..262143. */
export const IMM18_UNSIGNED_MIN = 0;
export const IMM18_UNSIGNED_MAX = 262143;
/** Rango de offset26 con signo, en palabras. */
export const OFFSET26_MIN = -33554432;
export const OFFSET26_MAX = 33554431;

export type Format = 'R' | 'I' | 'J';

/** Flags de condición. El orden canónico es Z, N, C, V. */
export const FLAG_ORDER = ['Z', 'N', 'C', 'V'] as const;
export type Flag = (typeof FLAG_ORDER)[number];

/**
 * Interpretación del campo inmediato/offset:
 * - `signed`: complemento a dos.
 * - `unsigned`: valor sin signo.
 * - `none`: la instrucción no usa ese campo.
 */
export type ImmediateSign = 'signed' | 'unsigned' | 'none';

/** Clase de operando que espera una instrucción. */
export type OperandKind = 'rd' | 'rs1' | 'rs2' | 'imm' | 'mem' | 'label';

export interface OperandSpec {
  readonly kind: OperandKind;
  /** Cota inferior para operandos inmediatos o desplazamientos de memoria. */
  readonly min?: number;
  /** Cota superior para operandos inmediatos o desplazamientos de memoria. */
  readonly max?: number;
}

export interface InstructionSpec {
  /** Opcode de 6 bits (bits 31-26). */
  readonly opcode: number;
  /** Mnemónico en mayúsculas. */
  readonly mnemonic: string;
  readonly format: Format;
  /** Operandos esperados, en el orden en que se escriben. */
  readonly operands: readonly OperandSpec[];
  /** Signo del inmediato/offset de la instrucción. */
  readonly immediate: ImmediateSign;
  /** Flags que modifica (vacío = no toca flags). */
  readonly flags: readonly Flag[];
  /** Semántica resumida para UI y documentación. */
  readonly description: string;
}

/**
 * Señales de control generadas por DECODE (docs/ISA.md §9).
 * `ALUOp` usa el nombre canónico de la operación; `NONE` indica que la ALU
 * no participa en la instrucción.
 */
export interface ControlSignals {
  RegWrite: boolean;
  ALUSrc: boolean;
  ALUOp: string;
  MemRead: boolean;
  MemWrite: boolean;
  MemToReg: boolean;
  Branch: boolean;
  Jump: boolean;
  FlagsWrite: boolean;
}

const RD: OperandSpec = { kind: 'rd' };
const RS1: OperandSpec = { kind: 'rs1' };
const RS2: OperandSpec = { kind: 'rs2' };
const IMM: OperandSpec = { kind: 'imm', min: IMM18_MIN, max: IMM18_MAX };
const IMM_UNSIGNED: OperandSpec = {
  kind: 'imm',
  min: IMM18_UNSIGNED_MIN,
  max: IMM18_UNSIGNED_MAX,
};
const IMM_SHIFT: OperandSpec = { kind: 'imm', min: 0, max: 31 };
const MEM: OperandSpec = { kind: 'mem', min: IMM18_MIN, max: IMM18_MAX };
const LABEL: OperandSpec = { kind: 'label' };

const NO_FLAGS: readonly Flag[] = [];
const ZN: readonly Flag[] = ['Z', 'N'];
const ZNCV: readonly Flag[] = ['Z', 'N', 'C', 'V'];

/**
 * Tabla completa de instrucciones reales del MVP, indexada por mnemónico.
 * Los huecos de opcode no están asignados (ver docs/ISA.md §4).
 */
export const INSTRUCTIONS = {
  NOP: {
    opcode: 0x00,
    mnemonic: 'NOP',
    format: 'J',
    operands: [],
    immediate: 'none',
    flags: NO_FLAGS,
    description: 'No hace nada.',
  },
  HALT: {
    opcode: 0x01,
    mnemonic: 'HALT',
    format: 'J',
    operands: [],
    immediate: 'none',
    flags: NO_FLAGS,
    description: 'Detiene la CPU.',
  },
  ADD: {
    opcode: 0x02,
    mnemonic: 'ADD',
    format: 'R',
    operands: [RD, RS1, RS2],
    immediate: 'none',
    flags: ZNCV,
    description: 'rd ← rs1 + rs2.',
  },
  SUB: {
    opcode: 0x03,
    mnemonic: 'SUB',
    format: 'R',
    operands: [RD, RS1, RS2],
    immediate: 'none',
    flags: ZNCV,
    description: 'rd ← rs1 − rs2.',
  },
  MUL: {
    opcode: 0x04,
    mnemonic: 'MUL',
    format: 'R',
    operands: [RD, RS1, RS2],
    immediate: 'none',
    flags: ZN,
    description: 'rd ← 32 bits bajos de rs1 · rs2.',
  },
  DIV: {
    opcode: 0x05,
    mnemonic: 'DIV',
    format: 'R',
    operands: [RD, RS1, RS2],
    immediate: 'none',
    flags: NO_FLAGS,
    description: 'rd ← rs1 / rs2 con signo; rs2 = 0 produce DIV_BY_ZERO.',
  },
  MOD: {
    opcode: 0x06,
    mnemonic: 'MOD',
    format: 'R',
    operands: [RD, RS1, RS2],
    immediate: 'none',
    flags: NO_FLAGS,
    description: 'rd ← rs1 % rs2; rs2 = 0 produce DIV_BY_ZERO.',
  },
  AND: {
    opcode: 0x07,
    mnemonic: 'AND',
    format: 'R',
    operands: [RD, RS1, RS2],
    immediate: 'none',
    flags: ZN,
    description: 'rd ← rs1 & rs2.',
  },
  OR: {
    opcode: 0x08,
    mnemonic: 'OR',
    format: 'R',
    operands: [RD, RS1, RS2],
    immediate: 'none',
    flags: ZN,
    description: 'rd ← rs1 | rs2.',
  },
  XOR: {
    opcode: 0x09,
    mnemonic: 'XOR',
    format: 'R',
    operands: [RD, RS1, RS2],
    immediate: 'none',
    flags: ZN,
    description: 'rd ← rs1 ^ rs2.',
  },
  NOT: {
    opcode: 0x0a,
    mnemonic: 'NOT',
    format: 'R',
    operands: [RD, RS1],
    immediate: 'none',
    flags: ZN,
    description: 'rd ← ~rs1.',
  },
  SHL: {
    opcode: 0x0b,
    mnemonic: 'SHL',
    format: 'R',
    operands: [RD, RS1, RS2],
    immediate: 'none',
    flags: ZN,
    description: 'rd ← rs1 << (rs2 & 31).',
  },
  SHR: {
    opcode: 0x0c,
    mnemonic: 'SHR',
    format: 'R',
    operands: [RD, RS1, RS2],
    immediate: 'none',
    flags: ZN,
    description: 'rd ← rs1 >>> (rs2 & 31).',
  },
  SAR: {
    opcode: 0x0d,
    mnemonic: 'SAR',
    format: 'R',
    operands: [RD, RS1, RS2],
    immediate: 'none',
    flags: ZN,
    description: 'rd ← rs1 >> (rs2 & 31), aritmético.',
  },
  CMP: {
    opcode: 0x0e,
    mnemonic: 'CMP',
    format: 'R',
    operands: [RS1, RS2],
    immediate: 'none',
    flags: ZNCV,
    description: 'Calcula rs1 − rs2 y descarta el resultado (rd = 0).',
  },
  MOV: {
    opcode: 0x0f,
    mnemonic: 'MOV',
    format: 'R',
    operands: [RD, RS1],
    immediate: 'none',
    flags: NO_FLAGS,
    description: 'rd ← rs1.',
  },
  ADDI: {
    opcode: 0x10,
    mnemonic: 'ADDI',
    format: 'I',
    operands: [RD, RS1, IMM],
    immediate: 'signed',
    flags: ZNCV,
    description: 'rd ← rs1 + imm (con signo).',
  },
  ANDI: {
    opcode: 0x11,
    mnemonic: 'ANDI',
    format: 'I',
    operands: [RD, RS1, IMM_UNSIGNED],
    immediate: 'unsigned',
    flags: ZN,
    description: 'rd ← rs1 & imm (imm sin signo).',
  },
  ORI: {
    opcode: 0x12,
    mnemonic: 'ORI',
    format: 'I',
    operands: [RD, RS1, IMM_UNSIGNED],
    immediate: 'unsigned',
    flags: ZN,
    description: 'rd ← rs1 | imm (imm sin signo).',
  },
  SHLI: {
    opcode: 0x13,
    mnemonic: 'SHLI',
    format: 'I',
    operands: [RD, RS1, IMM_SHIFT],
    immediate: 'unsigned',
    flags: ZN,
    description: 'rd ← rs1 << imm (imm 0..31).',
  },
  SHRI: {
    opcode: 0x14,
    mnemonic: 'SHRI',
    format: 'I',
    operands: [RD, RS1, IMM_SHIFT],
    immediate: 'unsigned',
    flags: ZN,
    description: 'rd ← rs1 >>> imm (imm 0..31).',
  },
  CMPI: {
    opcode: 0x15,
    mnemonic: 'CMPI',
    format: 'I',
    operands: [RS1, IMM],
    immediate: 'signed',
    flags: ZNCV,
    description: 'Calcula rs1 − imm y descarta el resultado (rd = 0).',
  },
  LUI: {
    opcode: 0x16,
    mnemonic: 'LUI',
    format: 'I',
    operands: [RD, IMM_UNSIGNED],
    immediate: 'unsigned',
    flags: NO_FLAGS,
    description: 'rd ← imm18 << 14.',
  },
  LW: {
    opcode: 0x18,
    mnemonic: 'LW',
    format: 'I',
    operands: [RD, MEM],
    immediate: 'signed',
    flags: NO_FLAGS,
    description: 'rd ← Mem32[rs1 + imm].',
  },
  SW: {
    opcode: 0x19,
    mnemonic: 'SW',
    format: 'I',
    operands: [RD, MEM],
    immediate: 'signed',
    flags: NO_FLAGS,
    description: 'Mem32[rs1 + imm] ← rd.',
  },
  PUSH: {
    opcode: 0x1c,
    mnemonic: 'PUSH',
    format: 'R',
    operands: [RD],
    immediate: 'none',
    flags: NO_FLAGS,
    description: 'SP ← SP − 4; Mem[SP] ← rd.',
  },
  POP: {
    opcode: 0x1d,
    mnemonic: 'POP',
    format: 'R',
    operands: [RD],
    immediate: 'none',
    flags: NO_FLAGS,
    description: 'rd ← Mem[SP]; SP ← SP + 4.',
  },
  JMP: {
    opcode: 0x20,
    mnemonic: 'JMP',
    format: 'J',
    operands: [LABEL],
    immediate: 'signed',
    flags: NO_FLAGS,
    description: 'PC ← destino.',
  },
  CALL: {
    opcode: 0x21,
    mnemonic: 'CALL',
    format: 'J',
    operands: [LABEL],
    immediate: 'signed',
    flags: NO_FLAGS,
    description: 'PUSH(PC siguiente); PC ← destino.',
  },
  RET: {
    opcode: 0x22,
    mnemonic: 'RET',
    format: 'J',
    operands: [],
    immediate: 'none',
    flags: NO_FLAGS,
    description: 'PC ← POP().',
  },
  BEQ: {
    opcode: 0x23,
    mnemonic: 'BEQ',
    format: 'J',
    operands: [LABEL],
    immediate: 'signed',
    flags: NO_FLAGS,
    description: 'Salta si Z = 1.',
  },
  BNE: {
    opcode: 0x24,
    mnemonic: 'BNE',
    format: 'J',
    operands: [LABEL],
    immediate: 'signed',
    flags: NO_FLAGS,
    description: 'Salta si Z = 0.',
  },
  BLT: {
    opcode: 0x25,
    mnemonic: 'BLT',
    format: 'J',
    operands: [LABEL],
    immediate: 'signed',
    flags: NO_FLAGS,
    description: 'Salta si N ≠ V.',
  },
  BGE: {
    opcode: 0x26,
    mnemonic: 'BGE',
    format: 'J',
    operands: [LABEL],
    immediate: 'signed',
    flags: NO_FLAGS,
    description: 'Salta si N = V.',
  },
  BGT: {
    opcode: 0x27,
    mnemonic: 'BGT',
    format: 'J',
    operands: [LABEL],
    immediate: 'signed',
    flags: NO_FLAGS,
    description: 'Salta si Z = 0 y N = V.',
  },
  BLE: {
    opcode: 0x28,
    mnemonic: 'BLE',
    format: 'J',
    operands: [LABEL],
    immediate: 'signed',
    flags: NO_FLAGS,
    description: 'Salta si Z = 1 o N ≠ V.',
  },
} as const satisfies Record<string, InstructionSpec>;

export const INSTRUCTION_LIST: readonly InstructionSpec[] =
  Object.values(INSTRUCTIONS);

/** Búsqueda por opcode. Los opcodes ausentes son inválidos en el MVP. */
export const INSTRUCTION_BY_OPCODE: ReadonlyMap<number, InstructionSpec> =
  new Map(INSTRUCTION_LIST.map((spec) => [spec.opcode, spec] as const));

/** Búsqueda por mnemónico en mayúsculas. */
export const INSTRUCTION_BY_MNEMONIC: ReadonlyMap<string, InstructionSpec> =
  new Map(INSTRUCTION_LIST.map((spec) => [spec.mnemonic, spec] as const));

/** Busca una instrucción real por opcode. */
export function instructionByOpcode(
  opcode: number,
): InstructionSpec | undefined {
  return INSTRUCTION_BY_OPCODE.get(opcode);
}

/** Busca una instrucción real por mnemónico (insensible a mayúsculas). */
export function instructionByMnemonic(
  mnemonic: string,
): InstructionSpec | undefined {
  return INSTRUCTION_BY_MNEMONIC.get(mnemonic.toUpperCase());
}

const NO_CONTROL: ControlSignals = {
  RegWrite: false,
  ALUSrc: false,
  ALUOp: 'NONE',
  MemRead: false,
  MemWrite: false,
  MemToReg: false,
  Branch: false,
  Jump: false,
  FlagsWrite: false,
};

function withControl(overrides: Partial<ControlSignals>): ControlSignals {
  return { ...NO_CONTROL, ...overrides };
}

/**
 * Señales de control por mnemónico, transcritas de docs/ISA.md §9.
 *
 * `ALUOp` contiene la operación concreta que debe ejecutar la ALU
 * (`op` en la tabla normativa). Las instrucciones que no usan la ALU
 * llevan `NONE`.
 */
export const CONTROL_BY_MNEMONIC: ReadonlyMap<string, ControlSignals> = new Map(
  [
    ['ADD', withControl({ RegWrite: true, ALUOp: 'ADD', FlagsWrite: true })],
    ['SUB', withControl({ RegWrite: true, ALUOp: 'SUB', FlagsWrite: true })],
    ['MUL', withControl({ RegWrite: true, ALUOp: 'MUL', FlagsWrite: true })],
    ['DIV', withControl({ RegWrite: true, ALUOp: 'DIV' })],
    ['MOD', withControl({ RegWrite: true, ALUOp: 'MOD' })],
    ['AND', withControl({ RegWrite: true, ALUOp: 'AND', FlagsWrite: true })],
    ['OR', withControl({ RegWrite: true, ALUOp: 'OR', FlagsWrite: true })],
    ['XOR', withControl({ RegWrite: true, ALUOp: 'XOR', FlagsWrite: true })],
    ['NOT', withControl({ RegWrite: true, ALUOp: 'NOT', FlagsWrite: true })],
    ['SHL', withControl({ RegWrite: true, ALUOp: 'SHL', FlagsWrite: true })],
    ['SHR', withControl({ RegWrite: true, ALUOp: 'SHR', FlagsWrite: true })],
    ['SAR', withControl({ RegWrite: true, ALUOp: 'SAR', FlagsWrite: true })],
    ['CMP', withControl({ ALUOp: 'SUB', FlagsWrite: true })],
    ['MOV', withControl({ RegWrite: true, ALUOp: 'MOV' })],
    [
      'ADDI',
      withControl({
        RegWrite: true,
        ALUSrc: true,
        ALUOp: 'ADD',
        FlagsWrite: true,
      }),
    ],
    [
      'ANDI',
      withControl({
        RegWrite: true,
        ALUSrc: true,
        ALUOp: 'AND',
        FlagsWrite: true,
      }),
    ],
    [
      'ORI',
      withControl({
        RegWrite: true,
        ALUSrc: true,
        ALUOp: 'OR',
        FlagsWrite: true,
      }),
    ],
    [
      'SHLI',
      withControl({
        RegWrite: true,
        ALUSrc: true,
        ALUOp: 'SHL',
        FlagsWrite: true,
      }),
    ],
    [
      'SHRI',
      withControl({
        RegWrite: true,
        ALUSrc: true,
        ALUOp: 'SHR',
        FlagsWrite: true,
      }),
    ],
    [
      'CMPI',
      withControl({ ALUSrc: true, ALUOp: 'SUB', FlagsWrite: true }),
    ],
    ['LUI', withControl({ RegWrite: true, ALUSrc: true, ALUOp: 'LUI' })],
    [
      'LW',
      withControl({
        RegWrite: true,
        ALUSrc: true,
        ALUOp: 'ADD',
        MemRead: true,
        MemToReg: true,
      }),
    ],
    [
      'SW',
      withControl({ ALUSrc: true, ALUOp: 'ADD', MemWrite: true }),
    ],
    ['PUSH', withControl({ MemWrite: true })],
    ['POP', withControl({ RegWrite: true, MemRead: true, MemToReg: true })],
    ['JMP', withControl({ Jump: true })],
    ['CALL', withControl({ MemWrite: true, Jump: true })],
    ['RET', withControl({ MemRead: true, Jump: true })],
    ['BEQ', withControl({ Branch: true })],
    ['BNE', withControl({ Branch: true })],
    ['BLT', withControl({ Branch: true })],
    ['BGE', withControl({ Branch: true })],
    ['BGT', withControl({ Branch: true })],
    ['BLE', withControl({ Branch: true })],
    ['NOP', withControl({})],
    ['HALT', withControl({})],
  ] as const,
);

/**
 * Devuelve las señales de control de una instrucción real.
 * Si el mnemónico no está en la tabla (caso imposible para specs de
 * `INSTRUCTIONS`), devuelve todas las señales desactivadas.
 */
export function controlSignalsFor(spec: InstructionSpec): ControlSignals {
  return { ...(CONTROL_BY_MNEMONIC.get(spec.mnemonic) ?? NO_CONTROL) };
}

/** Operando de una pseudoinstrucción. */
export type PseudoOperandKind = 'rd' | 'immOrLabel';

export type PseudoMnemonic = 'LI' | 'INC' | 'DEC' | 'CLR';

export interface PseudoInstructionSpec {
  readonly mnemonic: PseudoMnemonic;
  readonly operands: readonly PseudoOperandKind[];
  /** Número máximo de palabras que puede emitir la expansión. */
  readonly maxWords: 1 | 2;
  readonly description: string;
}

/**
 * Pseudoinstrucciones definidas por docs/ISA.md §5. Sus expansiones se
 * construyen con las instrucciones reales de la tabla, nunca con opcodes
 * literales duplicados.
 */
export const PSEUDO_INSTRUCTIONS = {
  LI: {
    mnemonic: 'LI',
    operands: ['rd', 'immOrLabel'],
    maxWords: 2,
    description:
      'Carga un inmediato o una dirección. Si es etiqueta, siempre ocupa 2 palabras (LUI + ORI).',
  },
  INC: {
    mnemonic: 'INC',
    operands: ['rd'],
    maxWords: 1,
    description: 'rd ← rd + 1 (ADDI rd, rd, 1).',
  },
  DEC: {
    mnemonic: 'DEC',
    operands: ['rd'],
    maxWords: 1,
    description: 'rd ← rd − 1 (ADDI rd, rd, −1).',
  },
  CLR: {
    mnemonic: 'CLR',
    operands: ['rd'],
    maxWords: 1,
    description: 'rd ← 0 (MOV rd, R0).',
  },
} as const satisfies Record<PseudoMnemonic, PseudoInstructionSpec>;

export const PSEUDO_LIST: readonly PseudoInstructionSpec[] =
  Object.values(PSEUDO_INSTRUCTIONS);

export const PSEUDO_BY_MNEMONIC: ReadonlyMap<string, PseudoInstructionSpec> =
  new Map(PSEUDO_LIST.map((spec) => [spec.mnemonic, spec] as const));

/** Busca una pseudoinstrucción por mnemónico (insensible a mayúsculas). */
export function pseudoInstructionByMnemonic(
  mnemonic: string,
): PseudoInstructionSpec | undefined {
  return PSEUDO_BY_MNEMONIC.get(mnemonic.toUpperCase());
}

/** Extiende signo de un valor de `bits` bits (1..32) a 32 bits. */
export function signExtend(value: number, bits: number): number {
  const shift = 32 - bits;
  return (value << shift) >> shift;
}

/**
 * Formato R: opcode(6) | rd(4) | rs1(4) | rs2(4) | ceros(14).
 * Los campos no usados deben pasarse como 0.
 */
export function encodeR(
  opcode: number,
  rd: number,
  rs1: number,
  rs2: number,
): number {
  return (
    (((opcode & 0x3f) << 26) |
      ((rd & 0xf) << 22) |
      ((rs1 & 0xf) << 18) |
      ((rs2 & 0xf) << 14)) >>>
    0
  );
}

/**
 * Formato I: opcode(6) | rd(4) | rs1(4) | imm18(18).
 * El inmediato se enmascara a 18 bits; la validación de rango es del
 * ensamblador.
 */
export function encodeI(
  opcode: number,
  rd: number,
  rs1: number,
  imm18: number,
): number {
  return (
    (((opcode & 0x3f) << 26) |
      ((rd & 0xf) << 22) |
      ((rs1 & 0xf) << 18) |
      (imm18 & 0x3ffff)) >>>
    0
  );
}

/**
 * Formato J: opcode(6) | offset26(26), offset en palabras con signo.
 * El offset se enmascara a 26 bits; la validación de rango es del ensamblador.
 */
export function encodeJ(opcode: number, offset26: number): number {
  return ((((opcode & 0x3f) << 26) | (offset26 & 0x3ffffff)) >>> 0);
}

export interface DecodedInstruction {
  readonly word: number;
  readonly opcode: number;
  /** Instrucción de la tabla, o null si el opcode no está asignado. */
  readonly spec: InstructionSpec | null;
  readonly mnemonic: string | null;
  /** Formato según la tabla; null si el opcode es inválido. */
  readonly format: Format | null;
  readonly rd: number;
  readonly rs1: number;
  readonly rs2: number;
  /** Campo imm18 crudo (18 bits sin signo). */
  readonly imm18: number;
  /**
   * imm18 interpretado según `spec.immediate`: sin signo para ANDI/ORI/LUI/
   * SHLI/SHRI, con signo en el resto. Se extiende signo si no hay spec.
   */
  readonly imm: number;
  /** Campo offset26 crudo (26 bits sin signo). */
  readonly offset26: number;
  /** Offset26 extendido a signo, en palabras. */
  readonly offset: number;
}

/**
 * Decodifica una palabra de 32 bits. Nunca lanza: los opcodes desconocidos
 * devuelven `spec = null` y `format = null` para que la CPU pueda emitir
 * INVALID_OPCODE.
 */
export function decode(word: number): DecodedInstruction {
  const normalized = word >>> 0;
  const opcode = (normalized >>> 26) & 0x3f;
  const spec = INSTRUCTION_BY_OPCODE.get(opcode) ?? null;
  const rd = (normalized >>> 22) & 0xf;
  const rs1 = (normalized >>> 18) & 0xf;
  const rs2 = (normalized >>> 14) & 0xf;
  const imm18 = normalized & 0x3ffff;
  const offset26 = normalized & 0x3ffffff;
  const imm =
    spec?.immediate === 'unsigned' ? imm18 : signExtend(imm18, 18);

  return {
    word: normalized,
    opcode,
    spec,
    mnemonic: spec?.mnemonic ?? null,
    format: spec?.format ?? null,
    rd,
    rs1,
    rs2,
    imm18,
    imm,
    offset26,
    offset: signExtend(offset26, 26),
  };
}

export interface InstructionField {
  name: string;
  high: number;
  low: number;
  bits: string;
  value: number;
}

/** Campos completos del IR, con bits crudos y su valor interpretado. */
export function instructionFields(decoded: DecodedInstruction): InstructionField[] {
  const binary = decoded.word.toString(2).padStart(32, '0');
  const field = (name: string, high: number, low: number, value?: number): InstructionField => {
    const bits = binary.slice(31 - high, 32 - low);
    return { name, high, low, bits, value: value ?? Number.parseInt(bits, 2) };
  };
  const opcode = field('opcode', 31, 26, decoded.opcode);
  switch (decoded.format) {
    case 'R':
      return [
        opcode, field('rd', 25, 22, decoded.rd), field('rs1', 21, 18, decoded.rs1),
        field('rs2', 17, 14, decoded.rs2), field('reservado', 13, 0),
      ];
    case 'I':
      return [
        opcode, field('rd', 25, 22, decoded.rd), field('rs1', 21, 18, decoded.rs1),
        field('imm18', 17, 0, decoded.imm),
      ];
    case 'J':
      return [opcode, field('offset26', 25, 0, decoded.offset)];
    case null:
      return [opcode, field('sin formato', 25, 0)];
  }
}
