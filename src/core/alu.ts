/**
 * ALU: operaciones aritméticas, lógicas, desplazamientos y rotaciones de 16 bits en
 * complemento a dos, con las banderas Z, N, C y V (AGENTS.md §3).
 *
 * `alu()` es una función pura: no toca memoria ni registros. Devuelve el resultado y las
 * cuatro banderas *calculadas*; la CPU solo aplica las que la instrucción declara en la
 * tabla de §3 (`OpcodeInfo.flags`), de modo que, p. ej., DIV no altera C ni V.
 *
 * Las 19 operaciones son: PASS (usada por LDA y POP), las 16 aritmético-lógicas y de
 * desplazamiento (ADD SUB MUL DIV MOD AND OR XOR NOT NEG SHL SHR SAR ROL ROR CMP) e
 * INC/DEC.
 *
 * Decisiones no especificadas en AGENTS.md:
 * - TODO(pregunta): §3 no define C ni V para MUL. Se toma C = 1 si el producto no cabe en
 *   16 bits sin signo y V = 1 si no cabe en 16 bits con signo.
 * - TODO(pregunta): en DIV/MOD con 0x8000 ÷ −1 el cociente exacto (32768) no cabe; se
 *   trunca a 16 bits (0x8000) en lugar de fallar, porque §3 solo define DIV_BY_ZERO.
 * - TODO(pregunta): el contador de un desplazamiento/rotación es el valor de B sin
 *   interpretar signo; con 0 no se desplaza (C = 0) y con 16 o más el resultado se satura
 *   (C = 0). En ROL/ROR el contador se toma módulo 16.
 */

import { CpuFault } from './fault';
import type { SwFlags } from './isa';

/** Las 19 operaciones de la ALU. */
export type AluOp =
  | 'PASS'
  | 'ADD'
  | 'SUB'
  | 'MUL'
  | 'DIV'
  | 'MOD'
  | 'AND'
  | 'OR'
  | 'XOR'
  | 'NOT'
  | 'NEG'
  | 'SHL'
  | 'SHR'
  | 'SAR'
  | 'ROL'
  | 'ROR'
  | 'CMP'
  | 'INC'
  | 'DEC';

/** Operaciones de la ALU, en orden. */
export const ALU_OPS: readonly AluOp[] = [
  'PASS',
  'ADD',
  'SUB',
  'MUL',
  'DIV',
  'MOD',
  'AND',
  'OR',
  'XOR',
  'NOT',
  'NEG',
  'SHL',
  'SHR',
  'SAR',
  'ROL',
  'ROR',
  'CMP',
  'INC',
  'DEC',
];

/** Resultado de una operación de la ALU. */
export interface AluResult {
  /** Resultado de 16 bits. */
  result: number;
  flags: SwFlags;
  /** Entrada A ya recortada a 16 bits (el ACC). */
  aluA: number;
  /** Entrada B ya recortada a 16 bits (el operando). */
  aluB: number;
}

const MASK = 0xffff;
const SIGN = 0x8000;

/** Interpreta un patrón de 16 bits como entero con signo. */
function toSigned(value: number): number {
  return value & SIGN ? value - 0x10000 : value;
}

function packFlags(z: boolean, n: boolean, c: boolean, v: boolean): SwFlags {
  return { z: z ? 1 : 0, n: n ? 1 : 0, c: c ? 1 : 0, v: v ? 1 : 0 };
}

/** Suma de 16 bits: resultado, acarreo de salida y desbordamiento con signo. */
function add16(a: number, b: number): { result: number; c: boolean; v: boolean } {
  const total = a + b;
  const result = total & MASK;
  return { result, c: total > MASK, v: ((a ^ result) & (b ^ result) & SIGN) !== 0 };
}

/** Resta de 16 bits: resultado, préstamo y desbordamiento con signo. */
function sub16(a: number, b: number): { result: number; c: boolean; v: boolean } {
  const result = (a - b) & MASK;
  return { result, c: a < b, v: ((a ^ b) & (a ^ result) & SIGN) !== 0 };
}

/** Desplazamiento lógico a la izquierda con «último bit expulsado». */
function shiftLeft(a: number, count: number): { result: number; c: boolean } {
  if (count === 0) return { result: a, c: false };
  if (count >= 16) return { result: 0, c: false };
  return { result: (a << count) & MASK, c: ((a >>> (16 - count)) & 1) !== 0 };
}

/** Desplazamiento lógico a la derecha con «último bit expulsado». */
function shiftRight(a: number, count: number): { result: number; c: boolean } {
  if (count === 0) return { result: a, c: false };
  if (count >= 16) return { result: 0, c: false };
  return { result: a >>> count, c: ((a >>> (count - 1)) & 1) !== 0 };
}

/**
 * Ejecuta una operación de la ALU.
 *
 * @param op operación.
 * @param a  entrada A (el ACC), recortada a 16 bits.
 * @param b  entrada B (el operando), recortada a 16 bits. La ignoran NOT, NEG, INC y DEC.
 * @throws CpuFault `DIV_BY_ZERO` si el divisor de DIV o MOD es 0.
 */
export function alu(op: AluOp, a: number, b: number): AluResult {
  const left = a & MASK;
  const right = b & MASK;
  let result = 0;
  let c = false;
  let v = false;

  switch (op) {
    case 'PASS':
      result = right;
      break;

    case 'ADD': {
      const outcome = add16(left, right);
      result = outcome.result;
      c = outcome.c;
      v = outcome.v;
      break;
    }

    case 'SUB': {
      const outcome = sub16(left, right);
      result = outcome.result;
      c = outcome.c;
      v = outcome.v;
      break;
    }

    case 'MUL': {
      const product = left * right;
      result = product & MASK;
      c = product > MASK;
      const signed = toSigned(left) * toSigned(right);
      v = signed < -32768 || signed > 32767;
      break;
    }

    case 'DIV': {
      const divisor = toSigned(right);
      if (divisor === 0) throw new CpuFault('DIV_BY_ZERO', 'División por cero (DIV)');
      result = Math.trunc(toSigned(left) / divisor) & MASK;
      break;
    }

    case 'MOD': {
      const divisor = toSigned(right);
      if (divisor === 0) throw new CpuFault('DIV_BY_ZERO', 'División por cero (MOD)');
      result = (toSigned(left) % divisor) & MASK;
      break;
    }

    case 'AND':
      result = left & right;
      break;

    case 'OR':
      result = left | right;
      break;

    case 'XOR':
      result = left ^ right;
      break;

    case 'NOT':
      result = ~left & MASK;
      break;

    case 'NEG': {
      const outcome = sub16(0, left);
      result = outcome.result;
      c = outcome.c;
      v = outcome.v;
      break;
    }

    case 'SHL': {
      const outcome = shiftLeft(left, right);
      result = outcome.result;
      c = outcome.c;
      break;
    }

    case 'SHR': {
      const outcome = shiftRight(left, right);
      result = outcome.result;
      c = outcome.c;
      break;
    }

    case 'SAR': {
      if (right === 0) {
        result = left;
      } else if (right >= 16) {
        result = left & SIGN ? MASK : 0;
      } else {
        result = (toSigned(left) >> right) & MASK;
        c = ((left >>> (right - 1)) & 1) !== 0;
      }
      break;
    }

    case 'ROL': {
      const count = right % 16;
      if (count !== 0) {
        result = ((left << count) | (left >>> (16 - count))) & MASK;
        c = ((left >>> (16 - count)) & 1) !== 0;
      } else {
        result = left;
      }
      break;
    }

    case 'ROR': {
      const count = right % 16;
      if (count !== 0) {
        result = ((left >>> count) | (left << (16 - count))) & MASK;
        c = ((left >>> (count - 1)) & 1) !== 0;
      } else {
        result = left;
      }
      break;
    }

    case 'CMP': {
      const outcome = sub16(left, right);
      result = outcome.result;
      c = outcome.c;
      v = outcome.v;
      break;
    }

    case 'INC': {
      const outcome = add16(left, 1);
      result = outcome.result;
      c = outcome.c;
      v = outcome.v;
      break;
    }

    case 'DEC': {
      const outcome = sub16(left, 1);
      result = outcome.result;
      c = outcome.c;
      v = outcome.v;
      break;
    }

    default:
      throw new CpuFault('INVALID_OPCODE', `Operación de ALU desconocida: ${String(op)}`);
  }

  return {
    result,
    flags: packFlags(result === 0, (result & SIGN) !== 0, c, v),
    aluA: left,
    aluB: right,
  };
}
