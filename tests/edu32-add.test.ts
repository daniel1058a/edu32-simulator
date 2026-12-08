import { describe, expect, it } from 'vitest';
import { assemble } from '../src/core/edu32/assembler';
import { CPU } from '../src/core/edu32/cpu';
import { decode, instructionFields } from '../src/core/edu32/isa';
import { advanceFrame, captureFrame } from '../src/components/edu32/simulatorView';
import suma from '../src/examples/edu32-suma.asm?raw';

describe('demostración de suma EDU-32', () => {
  it('conserva la codificación, las ocho transferencias y la escritura exclusiva en registros', () => {
    const result = assemble(suma);
    if (!result.ok) throw new Error(JSON.stringify(result.errors));
    expect(Array.from(result.program.words)).toEqual([0x40400005, 0x40800003, 0x08c48000, 0x04000000]);
    const cpu = new CPU(result.program);
    cpu.stepInstruction();
    cpu.stepInstruction();
    expect([cpu.pc, cpu.getRegister(1), cpu.getRegister(2), cpu.getRegister(3)]).toEqual([8, 5, 3, 0]);
    const expected = [
      ['F1', 'FETCH', [['pc-mar', 8]]],
      ['F2', 'FETCH', [['mar-ram', 8], ['control-ram', 'MemRead'], ['ram-mdr', 0x08c48000]]],
      ['F3', 'FETCH', [['mdr-ir', 0x08c48000]]],
      ['F4', 'FETCH', [['increment-pc', 12]]],
      ['D1', 'DECODE', [['ir-decoder', 0x08c48000], ['decoder-control', 'ADD']]],
      ['D2', 'DECODE', [['register-a', 5], ['register-b', 3], ['decoder-registers', 'R1, R2'], ['mux-alu', 3], ['control-mux', 'Registro']]],
      ['E1', 'EXECUTE', [['control-alu', 'ADD'], ['alu-result', 8]]],
      ['W1', 'WRITEBACK', [['result-flags', 'Z · N · C · V'], ['alu-writeback', 8], ['writeback-registers', 8]]],
    ] as const;
    let frame = captureFrame(cpu);
    for (const [micro, phase, transfers] of expected) {
      frame = advanceFrame(cpu, frame);
      expect(frame.last?.micro).toBe(micro);
      expect(frame.last?.phase).toBe(phase);
      expect(frame.last?.address).toBe(8);
      expect(frame.last?.transfers).toEqual(transfers.map(([path, value]) => ({ path, value })));
      expect(frame.last?.memAccess?.kind).not.toBe('W');
      expect(result.program.instructions[Math.floor(frame.last!.address / 4)].word).toBe(0x08c48000);
    }
    expect(frame.current.map(({ micro }) => micro)).toEqual(expected.map(([micro]) => micro));
    expect(frame.last?.regWrites).toEqual([{ reg: 'R3', old: 0, new: 8 }]);
    expect(frame.flags).toEqual({ Z: false, N: false, C: false, V: false });
    expect(frame.registers.slice(1, 4)).toEqual([5, 3, 8]);
    expect(instructionFields(decode(0x08c48000)).map(({ value }) => value)).toEqual([2, 3, 1, 2, 0]);
    expect(advanceFrame(cpu, frame).last?.address).toBe(12);
  });
});
