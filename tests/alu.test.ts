import { describe, expect, it } from 'vitest';
import { ALU_OPS, alu, type AluOp } from '../src/core/alu';
import { CpuFault } from '../src/core/fault';

/** Atajo: ejecuta y devuelve solo `{ result, flags }`. */
function run(op: AluOp, a: number, b: number) {
  const outcome = alu(op, a, b);
  return { result: outcome.result, flags: outcome.flags };
}

const ZNV = { z: 0, n: 0, c: 0, v: 0 };
const N = { z: 0, n: 1, c: 0, v: 0 };
const Z = { z: 1, n: 0, c: 0, v: 0 };

describe('alu: contrato', () => {
  it('declara las 19 operaciones', () => {
    expect(ALU_OPS).toHaveLength(19);
    expect(new Set(ALU_OPS).size).toBe(19);
  });

  it('recorta las entradas a 16 bits y devuelve aluA/aluB', () => {
    const outcome = alu('ADD', 0x1ffff, 0x10001);

    expect(outcome.aluA).toBe(0xffff);
    expect(outcome.aluB).toBe(0x0001);
    expect(outcome.result).toBe(0x0000);
  });

  it('devuelve un resultado de 16 bits y banderas 0/1 para todas las operaciones', () => {
    for (const op of ALU_OPS) {
      const outcome = alu(op, 0x1234, 0x0002);
      expect(outcome.result).toBeGreaterThanOrEqual(0);
      expect(outcome.result).toBeLessThanOrEqual(0xffff);
      for (const bit of Object.values(outcome.flags)) expect([0, 1]).toContain(bit);
    }
  });
});

describe('alu: operaciones', () => {
  it('PASS deja pasar B sin tocar C ni V', () => {
    expect(run('PASS', 0x1234, 0xabcd)).toEqual({ result: 0xabcd, flags: N });
    expect(run('PASS', 0x1234, 0x0000)).toEqual({ result: 0x0000, flags: Z });
  });

  it('ADD: 0x7FFF + 1 desborda con signo y no acarrea', () => {
    expect(run('ADD', 0x7fff, 0x0001)).toEqual({ result: 0x8000, flags: { z: 0, n: 1, c: 0, v: 1 } });
  });

  it('ADD: 0xFFFF + 1 acarrea y da cero', () => {
    expect(run('ADD', 0xffff, 0x0001)).toEqual({ result: 0x0000, flags: { z: 1, n: 0, c: 1, v: 0 } });
  });

  it('ADD: suma normal', () => {
    expect(run('ADD', 0x1234, 0x0001)).toEqual({ result: 0x1235, flags: ZNV });
  });

  it('SUB: 0 − 1 da 0xFFFF con préstamo', () => {
    expect(run('SUB', 0x0000, 0x0001)).toEqual({ result: 0xffff, flags: { z: 0, n: 1, c: 1, v: 0 } });
  });

  it('SUB: 0x8000 − 1 desborda con signo sin préstamo', () => {
    expect(run('SUB', 0x8000, 0x0001)).toEqual({ result: 0x7fff, flags: { z: 0, n: 0, c: 0, v: 1 } });
  });

  it('SUB: resta normal y cero', () => {
    expect(run('SUB', 0x0005, 0x0003)).toEqual({ result: 0x0002, flags: ZNV });
    expect(run('SUB', 0x0005, 0x0005)).toEqual({ result: 0x0000, flags: Z });
  });

  it('MUL: producto que cabe', () => {
    expect(run('MUL', 0x0002, 0x0003)).toEqual({ result: 0x0006, flags: ZNV });
  });

  it('MUL: 0x100 × 0x100 desborda los 16 bits', () => {
    expect(run('MUL', 0x0100, 0x0100)).toEqual({ result: 0x0000, flags: { z: 1, n: 0, c: 1, v: 1 } });
  });

  it('MUL: 0xFFFF × 2 (−1 × 2) cabe con signo', () => {
    expect(run('MUL', 0xffff, 0x0002)).toEqual({
      result: 0xfffe,
      flags: { z: 0, n: 1, c: 1, v: 0 },
    });
  });

  it('DIV: división entera con signo', () => {
    expect(run('DIV', 0x0007, 0x0002)).toEqual({ result: 0x0003, flags: ZNV });
    expect(run('DIV', 0xffff, 0x0002)).toEqual({ result: 0x0000, flags: Z });
    expect(run('DIV', 0x000a, 0xfffe)).toEqual({ result: 0xfffb, flags: N });
  });

  it('DIV: 0x8000 ÷ −1 se trunca a 16 bits', () => {
    expect(run('DIV', 0x8000, 0xffff).result).toBe(0x8000);
  });

  it('DIV: lanza CpuFault si el divisor es cero', () => {
    expect(() => alu('DIV', 10, 0)).toThrow(CpuFault);
    try {
      alu('DIV', 10, 0);
    } catch (error) {
      expect((error as CpuFault).code).toBe('DIV_BY_ZERO');
    }
  });

  it('MOD: resto con signo', () => {
    expect(run('MOD', 0x0007, 0x0002)).toEqual({ result: 0x0001, flags: ZNV });
    expect(run('MOD', 0xffff, 0x0002)).toEqual({ result: 0xffff, flags: N });
    expect(run('MOD', 0x000a, 0x0003)).toEqual({ result: 0x0001, flags: ZNV });
  });

  it('MOD: lanza CpuFault si el divisor es cero', () => {
    expect(() => alu('MOD', 10, 0)).toThrow(CpuFault);
  });

  it('AND', () => {
    expect(run('AND', 0xff00, 0x0ff0)).toEqual({ result: 0x0f00, flags: ZNV });
    expect(run('AND', 0xf0f0, 0x0f0f)).toEqual({ result: 0x0000, flags: Z });
  });

  it('OR', () => {
    expect(run('OR', 0xff00, 0x00ff)).toEqual({ result: 0xffff, flags: N });
    expect(run('OR', 0x0000, 0x0000)).toEqual({ result: 0x0000, flags: Z });
  });

  it('XOR', () => {
    expect(run('XOR', 0xffff, 0xffff)).toEqual({ result: 0x0000, flags: Z });
    expect(run('XOR', 0x0f0f, 0x00ff)).toEqual({ result: 0x0ff0, flags: ZNV });
  });

  it('NOT', () => {
    expect(run('NOT', 0x0000, 0)).toEqual({ result: 0xffff, flags: N });
    expect(run('NOT', 0xffff, 0)).toEqual({ result: 0x0000, flags: Z });
    expect(run('NOT', 0x0f0f, 0)).toEqual({ result: 0xf0f0, flags: N });
  });

  it('NEG: cero, −1 y el mínimo con signo', () => {
    expect(run('NEG', 0x0000, 0)).toEqual({ result: 0x0000, flags: Z });
    expect(run('NEG', 0x0001, 0)).toEqual({ result: 0xffff, flags: { z: 0, n: 1, c: 1, v: 0 } });
    expect(run('NEG', 0x8000, 0)).toEqual({ result: 0x8000, flags: { z: 0, n: 1, c: 1, v: 1 } });
    expect(run('NEG', 0x7fff, 0)).toEqual({ result: 0x8001, flags: { z: 0, n: 1, c: 1, v: 0 } });
  });

  it('SHL: último bit expulsado en el acarreo', () => {
    expect(run('SHL', 0x8000, 1)).toEqual({ result: 0x0000, flags: { z: 1, n: 0, c: 1, v: 0 } });
    expect(run('SHL', 0x0001, 15)).toEqual({ result: 0x8000, flags: N });
    expect(run('SHL', 0x1234, 0)).toEqual({ result: 0x1234, flags: ZNV });
    expect(run('SHL', 0x0001, 16)).toEqual({ result: 0x0000, flags: Z });
  });

  it('SHR: último bit expulsado en el acarreo', () => {
    expect(run('SHR', 0x0001, 1)).toEqual({ result: 0x0000, flags: { z: 1, n: 0, c: 1, v: 0 } });
    expect(run('SHR', 0x8000, 15)).toEqual({ result: 0x0001, flags: ZNV });
    expect(run('SHR', 0x8000, 16)).toEqual({ result: 0x0000, flags: Z });
  });

  it('SAR: mantiene el signo y expulsa el bit bajo', () => {
    expect(run('SAR', 0x8000, 1)).toEqual({ result: 0xc000, flags: N });
    expect(run('SAR', 0x0003, 1)).toEqual({ result: 0x0001, flags: { z: 0, n: 0, c: 1, v: 0 } });
    expect(run('SAR', 0xffff, 1)).toEqual({ result: 0xffff, flags: { z: 0, n: 1, c: 1, v: 0 } });
    expect(run('SAR', 0x8000, 16)).toEqual({ result: 0xffff, flags: N });
  });

  it('ROL: rota a la izquierda', () => {
    expect(run('ROL', 0x8000, 1)).toEqual({ result: 0x0001, flags: { z: 0, n: 0, c: 1, v: 0 } });
    expect(run('ROL', 0x0001, 15)).toEqual({ result: 0x8000, flags: N });
    expect(run('ROL', 0x1234, 16)).toEqual({ result: 0x1234, flags: ZNV });
  });

  it('ROR: rota a la derecha', () => {
    expect(run('ROR', 0x0001, 1)).toEqual({ result: 0x8000, flags: { z: 0, n: 1, c: 1, v: 0 } });
    expect(run('ROR', 0x8000, 1)).toEqual({ result: 0x4000, flags: ZNV });
  });

  it('CMP: calcula la resta y descarta el resultado', () => {
    expect(run('CMP', 0x0005, 0x0005)).toEqual({ result: 0x0000, flags: Z });
    expect(run('CMP', 0x0005, 0x0003)).toEqual({ result: 0x0002, flags: ZNV });
    expect(run('CMP', 0x0003, 0x0005)).toEqual({
      result: 0xfffe,
      flags: { z: 0, n: 1, c: 1, v: 0 },
    });
    expect(run('CMP', 0x8000, 0x0001)).toEqual({
      result: 0x7fff,
      flags: { z: 0, n: 0, c: 0, v: 1 },
    });
  });

  it('INC', () => {
    expect(run('INC', 0x7fff, 0)).toEqual({ result: 0x8000, flags: { z: 0, n: 1, c: 0, v: 1 } });
    expect(run('INC', 0xffff, 0)).toEqual({ result: 0x0000, flags: { z: 1, n: 0, c: 1, v: 0 } });
    expect(run('INC', 0x0001, 0)).toEqual({ result: 0x0002, flags: ZNV });
  });

  it('DEC', () => {
    expect(run('DEC', 0x0000, 0)).toEqual({ result: 0xffff, flags: { z: 0, n: 1, c: 1, v: 0 } });
    expect(run('DEC', 0x0001, 0)).toEqual({ result: 0x0000, flags: Z });
    expect(run('DEC', 0x8000, 0)).toEqual({ result: 0x7fff, flags: { z: 0, n: 0, c: 0, v: 1 } });
  });
});
