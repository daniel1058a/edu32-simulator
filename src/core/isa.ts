/**
 * ISA — tabla de los 32 opcodes y codificación de la instrucción de 16 bits (AGENTS.md §3).
 *
 * Formato de la palabra:
 *
 *    15      11 10 9  8 7            0
 *   +----------+--+----+--------------+
 *   |  opcode  |r | md |   operando   |
 *   +----------+--+----+--------------+
 *
 * Este archivo es la única fuente de verdad de la tabla: el ensamblador, la CPU y la UI
 * deben leer de aquí.
 *
 * Notas de decisiones no especificadas en AGENTS.md:
 * - TODO(pregunta): los modos de SHL/SHR/SAR/ROL/ROR no están detallados; se aceptan los
 *   mismos que para el resto de instrucciones con operando «op» (inmediato, directo e
 *   indirecto).
 * - TODO(pregunta): STA se limita a directo e indirecto (un inmediato como destino no
 *   tiene sentido) y los saltos/CALL a directo, porque §3 los describe como «dir».
 */

/** Bits de la palabra y de la instrucción (palabra = instrucción = 16 bits). */
export const WORD_BITS = 16;
export const INSTRUCTION_BITS = 16;
/** Bytes de una palabra (el PC avanza +2). */
export const WORD_BYTES = 2;

/** Posición y máscara de cada campo dentro de la palabra. */
export const OPCODE_SHIFT = 11;
export const MODE_SHIFT = 8;
export const OPCODE_MASK = 0x1f;
export const MODE_MASK = 0x03;
export const OPERAND_MASK = 0xff;
export const WORD_MASK = 0xffff;

/** Bandera de la palabra de estado SW (§3). */
export type Flag = 'Z' | 'N' | 'C' | 'V';

/** Bits de la palabra de estado SW (§3). */
export interface SwFlags {
  z: 0 | 1;
  n: 0 | 1;
  c: 0 | 1;
  v: 0 | 1;
}

/** Letra de bandera → clave de `SwFlags`. */
export const FLAG_KEY: Readonly<Record<Flag, keyof SwFlags>> = {
  Z: 'z',
  N: 'n',
  C: 'c',
  V: 'v',
};

/** Extiende con signo un valor de 8 bits (campo operando) a 16 bits. */
export function signExtend8(value: number): number {
  const byte = value & OPERAND_MASK;
  return byte >= 0x80 ? byte - 0x100 : byte;
}

/**
 * Modo de direccionamiento (campo `md`, 2 bits):
 * `00` implícito, `01` inmediato (8 bits con signo), `10` directo, `11` indirecto.
 */
export type AddressingMode = 'implied' | 'immediate' | 'direct' | 'indirect';

/** Nombre en español de cada modo, para los mensajes de error. */
export const MODE_LABEL: Readonly<Record<AddressingMode, string>> = {
  implied: 'implícito',
  immediate: 'inmediato',
  direct: 'directo',
  indirect: 'indirecto',
};

/** Modos válidos para una instrucción con operando «op». */
const OPERAND_MODES = ['immediate', 'direct', 'indirect'] as const;
/** Modos válidos para una instrucción sin operando. */
const NO_OPERAND_MODES = ['implied'] as const;
/** Modos válidos para una dirección de salto o de llamada («dir»). */
const ADDRESS_MODES = ['direct'] as const;
/** Modos válidos para el destino de STA. */
const STORE_MODES = ['direct', 'indirect'] as const;

/** Descripción de un opcode de la tabla. */
export interface OpcodeInfo {
  /** Número de opcode (0-31), igual a su posición en la tabla. */
  readonly opcode: number;
  readonly mnemonic: string;
  /** Modos de direccionamiento que acepta. */
  readonly modes: readonly AddressingMode[];
  /** Banderas de SW que modifica la instrucción. */
  readonly flags: readonly Flag[];
}

/** Los 32 opcodes, en orden (el índice coincide con el número de opcode). */
export const OPCODES: readonly OpcodeInfo[] = [
  { opcode: 0, mnemonic: 'NOP', modes: NO_OPERAND_MODES, flags: [] },
  { opcode: 1, mnemonic: 'HLT', modes: NO_OPERAND_MODES, flags: [] },
  { opcode: 2, mnemonic: 'LDA', modes: OPERAND_MODES, flags: ['Z', 'N'] },
  { opcode: 3, mnemonic: 'STA', modes: STORE_MODES, flags: [] },
  { opcode: 4, mnemonic: 'ADD', modes: OPERAND_MODES, flags: ['Z', 'N', 'C', 'V'] },
  { opcode: 5, mnemonic: 'SUB', modes: OPERAND_MODES, flags: ['Z', 'N', 'C', 'V'] },
  { opcode: 6, mnemonic: 'MUL', modes: OPERAND_MODES, flags: ['Z', 'N', 'C', 'V'] },
  { opcode: 7, mnemonic: 'DIV', modes: OPERAND_MODES, flags: ['Z', 'N'] },
  { opcode: 8, mnemonic: 'MOD', modes: OPERAND_MODES, flags: ['Z', 'N'] },
  { opcode: 9, mnemonic: 'AND', modes: OPERAND_MODES, flags: ['Z', 'N'] },
  { opcode: 10, mnemonic: 'OR', modes: OPERAND_MODES, flags: ['Z', 'N'] },
  { opcode: 11, mnemonic: 'XOR', modes: OPERAND_MODES, flags: ['Z', 'N'] },
  { opcode: 12, mnemonic: 'NOT', modes: NO_OPERAND_MODES, flags: ['Z', 'N'] },
  { opcode: 13, mnemonic: 'NEG', modes: NO_OPERAND_MODES, flags: ['Z', 'N', 'C', 'V'] },
  { opcode: 14, mnemonic: 'SHL', modes: OPERAND_MODES, flags: ['Z', 'N', 'C'] },
  { opcode: 15, mnemonic: 'SHR', modes: OPERAND_MODES, flags: ['Z', 'N', 'C'] },
  { opcode: 16, mnemonic: 'SAR', modes: OPERAND_MODES, flags: ['Z', 'N', 'C'] },
  { opcode: 17, mnemonic: 'ROL', modes: OPERAND_MODES, flags: ['Z', 'N', 'C'] },
  { opcode: 18, mnemonic: 'ROR', modes: OPERAND_MODES, flags: ['Z', 'N', 'C'] },
  { opcode: 19, mnemonic: 'CMP', modes: OPERAND_MODES, flags: ['Z', 'N', 'C', 'V'] },
  { opcode: 20, mnemonic: 'INC', modes: NO_OPERAND_MODES, flags: ['Z', 'N', 'V'] },
  { opcode: 21, mnemonic: 'DEC', modes: NO_OPERAND_MODES, flags: ['Z', 'N', 'V'] },
  { opcode: 22, mnemonic: 'JMP', modes: ADDRESS_MODES, flags: [] },
  { opcode: 23, mnemonic: 'JZ', modes: ADDRESS_MODES, flags: [] },
  { opcode: 24, mnemonic: 'JNZ', modes: ADDRESS_MODES, flags: [] },
  { opcode: 25, mnemonic: 'JN', modes: ADDRESS_MODES, flags: [] },
  { opcode: 26, mnemonic: 'JC', modes: ADDRESS_MODES, flags: [] },
  { opcode: 27, mnemonic: 'JV', modes: ADDRESS_MODES, flags: [] },
  { opcode: 28, mnemonic: 'CALL', modes: ADDRESS_MODES, flags: [] },
  { opcode: 29, mnemonic: 'RET', modes: NO_OPERAND_MODES, flags: [] },
  { opcode: 30, mnemonic: 'PUSH', modes: NO_OPERAND_MODES, flags: [] },
  { opcode: 31, mnemonic: 'POP', modes: NO_OPERAND_MODES, flags: ['Z', 'N'] },
];

/** Número de opcodes del conjunto de instrucciones. */
export const OPCODE_COUNT = OPCODES.length;

/** Tabla de opcodes indexada por mnemónico. */
export const OPCODE_BY_MNEMONIC: Readonly<Record<string, OpcodeInfo>> = Object.fromEntries(
  OPCODES.map((info) => [info.mnemonic, info]),
);

/** Devuelve la información de un mnemónico, o `undefined` si no existe. */
export function opcodeInfo(mnemonic: string): OpcodeInfo | undefined {
  return Object.prototype.hasOwnProperty.call(OPCODE_BY_MNEMONIC, mnemonic)
    ? OPCODE_BY_MNEMONIC[mnemonic]
    : undefined;
}

/** Instrucción decodificada: campos de la palabra de 16 bits. */
export interface Instruction {
  /** Opcode (0-31). */
  opcode: number;
  mode: AddressingMode;
  /**
   * Operando tal como está en el campo de 8 bits (0-255, sin signo). En modo
   * inmediato es el patrón de complemento a dos del valor con signo.
   */
  operand: number;
}

/** Código del campo `md` para un modo. */
export function modeCode(mode: AddressingMode): number {
  switch (mode) {
    case 'implied':
      return 0b00;
    case 'immediate':
      return 0b01;
    case 'direct':
      return 0b10;
    case 'indirect':
      return 0b11;
    default:
      throw new RangeError(`Modo de direccionamiento desconocido: ${String(mode)}`);
  }
}

/** Modo a partir del código del campo `md`. */
export function modeFromCode(code: number): AddressingMode {
  switch (code) {
    case 0b00:
      return 'implied';
    case 0b01:
      return 'immediate';
    case 0b10:
      return 'direct';
    case 0b11:
      return 'indirect';
    default:
      throw new RangeError(`Código de modo desconocido: ${code}`);
  }
}

/**
 * Codifica una instrucción en una palabra de 16 bits. El bit reservado `r` siempre
 * se escribe a 0. Lanza `RangeError` si algún campo no cabe.
 */
export function encode(instruction: Instruction): number {
  const { opcode, mode, operand } = instruction;

  if (!Number.isInteger(opcode) || opcode < 0 || opcode > OPCODE_MASK) {
    throw new RangeError(`Opcode fuera de rango (0-${OPCODE_MASK}): ${opcode}`);
  }
  if (!Number.isInteger(operand) || operand < 0 || operand > OPERAND_MASK) {
    throw new RangeError(`Operando fuera de rango (0-${OPERAND_MASK}): ${operand}`);
  }

  return ((opcode << OPCODE_SHIFT) | (modeCode(mode) << MODE_SHIFT) | operand) & WORD_MASK;
}

/** Decodifica una palabra de 16 bits en sus campos. */
export function decode(word: number): Instruction {
  if (!Number.isInteger(word) || word < 0 || word > WORD_MASK) {
    throw new RangeError(`Palabra fuera de rango (0-${WORD_MASK}): ${word}`);
  }

  return {
    opcode: (word >> OPCODE_SHIFT) & OPCODE_MASK,
    mode: modeFromCode((word >> MODE_SHIFT) & MODE_MASK),
    operand: word & OPERAND_MASK,
  };
}

/** Texto simbólico de una palabra, p. ej. `ADD #5`, `LDA 10` o `LDA [10]` (§5). */
export function disassemble(word: number): string {
  const { opcode, mode, operand } = decode(word);
  const { mnemonic } = OPCODES[opcode];
  switch (mode) {
    case 'implied':
      return mnemonic;
    case 'immediate':
      return `${mnemonic} #${signExtend8(operand)}`;
    case 'direct':
      return `${mnemonic} ${operand}`;
    case 'indirect':
      return `${mnemonic} [${operand}]`;
  }
}
