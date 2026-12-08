import { describe, expect, it } from 'vitest';
import { assemble } from '../src/core/edu32/assembler';
import { CPU } from '../src/core/edu32/cpu';
import factorial from '../src/examples/edu32-factorial.asm?raw';
import { decode, instructionFields } from '../src/core/edu32/isa';

function cpuFor(source: string) {
  const assembled = assemble(source);
  if (!assembled.ok) throw new Error(JSON.stringify(assembled.errors));
  return new CPU(assembled.program);
}

describe('micropasos EDU-32', () => {
  it('conserva los campos R, I y J de instrucciones ensambladas', () => {
    const result = assemble('LI R1, 5\nADD R3, R1, R2\nJMP fin\nNOP\nfin: HALT');
    if (!result.ok) throw new Error(JSON.stringify(result.errors));
    for (const [index, lengths, values] of [
      [0, [6, 4, 4, 18], [16, 1, 0, 5]],
      [1, [6, 4, 4, 4, 14], [2, 3, 1, 2, 0]],
      [2, [6, 26], [32, 1]],
    ] as const) {
      const fields = instructionFields(decode(result.program.instructions[index].word));
      expect(fields.map(({ bits }) => bits.length)).toEqual(lengths);
      expect(fields.map(({ value }) => value)).toEqual(values);
      expect(fields.map(({ bits }) => bits).join('')).toHaveLength(32);
    }
  });
  it('separa MAR, MDR, IR y el incremento de PC', () => {
    const cpu = cpuFor(factorial);
    expect(cpu.stepMicro().transfers).toContainEqual({ path: 'pc-mar', value: 0 });
    expect(cpu.ir).toBe(0);
    expect(cpu.stepMicro().transfers).toContainEqual({ path: 'ram-mdr', value: 0x40400005 });
    expect(cpu.mdr).toBe(0x40400005);
    expect(cpu.ir).toBe(0);
    expect(cpu.stepMicro().transfers).toContainEqual({ path: 'mdr-ir', value: 0x40400005 });
    expect(cpu.ir).toBe(0x40400005);
    expect(cpu.pc).toBe(0);
    expect(cpu.stepMicro().transfers).toContainEqual({ path: 'increment-pc', value: 4 });
    expect(cpu.pc).toBe(4);
  });

  it('expone campos, lecturas y escrituras reales y termina con R2 = 120', () => {
    const cpu = cpuFor(factorial);
    const targets: (number | string)[] = [];
    const results: number[] = [];
    let sawMulReads = false;
    let sawFields = false;

    for (let i = 0; i < 250 && cpu.status === 'RUNNING'; i += 1) {
      const step = cpu.stepMicro();
      if (step.decoded?.mnemonic === 'BLE') {
        sawFields = true;
        expect(step.decoded.fields.map((field) => field.bits.length)).toEqual([6, 26]);
        expect(step.decoded.fields[1]?.value).toBe(3);
      }
      if (step.regReads?.length === 2) {
        sawMulReads = true;
        expect(step.regReads.map((read) => read.reg)).toEqual(['R2', 'R1']);
      }
      for (const transfer of step.transfers) {
        if (transfer.path === 'branch-pc') targets.push(transfer.value);
      }
      for (const write of step.regWrites ?? []) {
        if (write.reg === 'R2') results.push(write.new);
      }
    }

    expect(sawFields && sawMulReads).toBe(true);
    expect(results).toEqual([1, 5, 20, 60, 120]);
    expect(targets).toEqual([8, 8, 8, 8, 28]);
    expect(cpu.status).toBe('HALTED');
    expect(cpu.getRegister(2)).toBe(120);
    expect(cpu.instructionCount).toBe(25);
    expect(cpu.pc).toBe(0x0020);
  });

  it('emite la dirección efectiva antes de escribir RAM y conserva el dato en MDR', () => {
    const cpu = cpuFor('LI R1, 42\nSW R1, [R0 + 0x4000]\nHALT');
    cpu.stepInstruction();
    const events = [];
    while (cpu.phase !== 'EXECUTE') events.push(cpu.stepMicro());
    expect(events.flatMap((event) => event.regReads ?? [])).toEqual([
      { port: 'A', reg: 'R0', value: 0 },
      { port: 'D', reg: 'R1', value: 42 },
    ]);
    expect(cpu.stepMicro().transfers).toContainEqual({ path: 'alu-mar', value: 0x4000 });
    expect(cpu.mar).toBe(0x4000);
    expect(cpu.stepMicro().transfers).toContainEqual({ path: 'registers-mdr', value: 42 });
    expect(cpu.readWord(0x4000)).toBe(0);
    expect(cpu.mdr).toBe(42);
    expect(cpu.stepMicro().transfers).toContainEqual({ path: 'mdr-ram', value: 42 });
    expect(cpu.readWord(0x4000)).toBe(42);
  });

  it('termina la instrucción en curso al cambiar de micropaso a instrucción', () => {
    const cpu = cpuFor(factorial);
    cpu.stepMicro();
    cpu.stepMicro();
    cpu.stepInstruction();
    expect(cpu.instructionCount).toBe(1);
    expect(cpu.pc).toBe(4);
    expect(cpu.getRegister(1)).toBe(5);
    expect(cpu.phase).toBe('FETCH');
  });
});
