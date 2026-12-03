import { describe, expect, it } from 'vitest';
import { aluOperations, evaluateAlu, type AluOperation } from '../aluCircuit';
import { assemble } from '../assembler';
import { CPU } from '../cpu';
import { controlSignalsFor, INSTRUCTION_LIST } from '../isa';

const original = { Z: false, N: true, C: true, V: true };

function compareWithCpu(operation: AluOperation, a: number, b: number, preset = false) {
  const signed = b | 0;
  const offset = signed < 0 ? String(signed) : `+${signed}`;
  const operands: Partial<Record<AluOperation, string>> = {
    ADDI: `R3,R1,${signed}`, CMPI: `R1,${signed}`, ANDI: `R3,R1,${b}`, ORI: `R3,R1,${b}`,
    SHLI: `R3,R1,${b}`, SHRI: `R3,R1,${b}`, NOT: 'R3,R1', MOV: 'R3,R1', CMP: 'R1,R2',
    LUI: `R3,${b}`, LW: `R3,[R1${offset}]`, SW: `R2,[R1${offset}]`,
  };
  const source = [
    `LI R1, ${a}`, `LI R2, ${b}`, `LI R6, ${preset ? '0x7fffffff' : '-1'}`, 'LI R7, 1', 'ADD R8,R6,R7',
    `${operation} ${operands[operation] ?? 'R3,R1,R2'}`, 'HALT',
  ].join('\n');
  const assembled = assemble(source);
  if (!assembled.ok) throw new Error(JSON.stringify(assembled.errors));
  const instruction = assembled.program.instructions.at(-2)!;
  const cpu = new CPU(assembled.program);
  while (cpu.status === 'RUNNING') {
    const trace = cpu.stepMicro();
    if (trace.address !== instruction.address || trace.micro !== 'E1') continue;
    const observed = trace.alu;
    const evaluated = evaluateAlu(operation, observed?.a ?? a, observed?.b ?? b, trace.before.flags);
    if ('fault' in evaluated) {
      expect(trace.after.fault?.code).toBe(evaluated.fault);
      expect(trace.alu).toBeUndefined();
      return;
    }
    expect(trace.after.fault).toBeNull();
    expect(trace.alu).toMatchObject({ result: evaluated.result, flags: evaluated.flags });
    expect(trace.after.flags).toEqual(trace.before.flags);
    while (cpu.status === 'RUNNING') {
      const next = cpu.stepMicro();
      if (next.micro === 'W1') {
        expect(next.after.flags).toEqual(evaluated.flags);
        return;
      }
    }
  }
  throw new Error(`No se observó ${operation} hasta completar la instrucción.`);
}

describe('modelo digital de la ALU EDU-32', () => {
  it('cubre las instrucciones de la ISA cuya señal ALUOp está activa', () => {
    expect([...aluOperations].sort()).toEqual(INSTRUCTION_LIST.filter((spec) =>
      controlSignalsFor(spec).ALUOp !== 'NONE',
    ).map(({ mnemonic }) => mnemonic).sort());
  });

  it('propaga acarreo desde el bit 0 al 31 y separa acarreo de desbordamiento', () => {
    const carry = evaluateAlu('ADD', 0xffffffff, 1, original);
    expect(carry).toMatchObject({ result: 0, flags: { Z: true, N: false, C: true, V: false } });
    expect(carry.stages.slice(1, 33).map(({ computedBits }) => computedBits)).toEqual(Array.from({ length: 32 }, (_, i) => i + 1));
    expect(carry.stages[32].cell).toMatchObject({ kind: 'adder', carries: [0, ...Array(32).fill(1)] });
    expect(evaluateAlu('ADD', 0x7fffffff, 1, original)).toMatchObject({ result: 0x80000000, flags: { C: false, V: true, N: true } });
    expect(evaluateAlu('SUB', 0, 1, original)).toMatchObject({ result: 0xffffffff, flags: { C: false, V: false } });
    expect(evaluateAlu('SUB', 7, 7, original)).toMatchObject({ result: 0, flags: { C: true, Z: true } });
  });

  it('muestra los cinco MUX de un desplazamiento y preserva C y V', () => {
    const shift = evaluateAlu('SAR', 0x80000000, 63, original);
    expect(shift).toMatchObject({ result: 0xffffffff, flags: original });
    expect(shift.stages.slice(1, 6).map(({ cell }) => cell)).toEqual(
      Array.from({ length: 5 }, () => expect.objectContaining({ kind: 'mux', select: 1 })),
    );
  });

  it.each(aluOperations)('contrasta %s con la CPU usando entradas reproducibles', (operation) => {
    const immediate18 = ['ADDI', 'CMPI', 'ANDI', 'ORI', 'LUI'].includes(operation);
    const shifts = operation === 'SHLI' || operation === 'SHRI';
    if (operation === 'LW' || operation === 'SW') {
      compareWithCpu(operation, 0x4004, 0xfffffffc);
      return;
    }
    let seed = 0xd24c0ffe;
    function word() {
      seed ^= seed << 13;
      seed ^= seed >>> 17;
      seed ^= seed << 5;
      return seed >>> 0;
    }
    const boundary = [0, 1, 0xffffffff, 0x80000000, 0x7fffffff, 0x80000001];
    for (let index = 0; index < 18; index += 1) {
      const a = boundary[index] ?? word();
      const rawB = boundary[boundary.length - 1 - index] ?? word();
      let b = shifts ? rawB & 31 : immediate18 ? rawB & 0x3ffff : rawB;
      if ((operation === 'ADDI' || operation === 'CMPI') && (b & 0x20000) !== 0) b = (b | ~0x3ffff) >>> 0;
      compareWithCpu(operation, a, b, (index & 1) === 1);
    }
  });

  it('valida división y resto con signo, desbordamiento modular y divisor cero', () => {
    for (const operation of ['DIV', 'MOD'] as const) {
      compareWithCpu(operation, 0x80000000, 0xffffffff);
      compareWithCpu(operation, 0xfffffff9, 2);
      compareWithCpu(operation, 7, 0xfffffffe);
      compareWithCpu(operation, 1, 0);
    }
  });
});
