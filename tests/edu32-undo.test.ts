import { describe, expect, it } from 'vitest';
import { assemble } from '../src/core/edu32/assembler';
import { CPU, MICRO_HISTORY_LIMIT } from '../src/core/edu32/cpu';
import factorial from '../src/examples/edu32-factorial.asm?raw';

function make(source: string) {
  const result = assemble(source);
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return new CPU(result.program);
}

describe('retroceso completo EDU-32', () => {
  it('restaura W1, operandos pendientes y permite volver a avanzar ADD', () => {
    const cpu = make('LI R1, 5\nLI R2, 3\nADD R3, R1, R2\nHALT');
    cpu.stepInstruction(); cpu.stepInstruction();
    while (cpu.phase !== 'WRITEBACK') cpu.stepMicro();
    const before = cpu.snapshot();
    expect(cpu.stepMicro().micro).toBe('W1');
    expect(cpu.getRegister(3)).toBe(8);
    expect(cpu.stepBack()).toBe(true);
    expect(cpu.snapshot()).toEqual(before);
    expect(cpu.getRegister(3)).toBe(0);
    cpu.stepMicro();
    expect(cpu.getRegister(3)).toBe(8);
  });

  it.each([
    factorial,
    'LI R1, 42\nSW R1, [R0 + 0x4000]\nLW R2, [R0 + 0x4000]\nHALT',
    'LI R1, 7\nPUSH R1\nPOP R2\nHALT',
    'LI R1, 1\nDIV R2, R1, R0',
  ])('revierte y reproduce cada micropaso, memoria, saltos, HALT y fallos', source => {
    const cpu = make(source);
    const states = [];
    while (cpu.status === 'RUNNING' && states.length < 400) {
      const snapshot = cpu.snapshot();
      const ram = Array.from({length: 65536}, (_,i) => cpu.readByte(i));
      const trace = cpu.stepMicro();
      states.push({ snapshot, ram, trace });
    }
    expect(cpu.status).not.toBe('RUNNING');
    for (const entry of states.reverse()) {
      expect(cpu.stepBack()).toBe(true);
      expect(cpu.snapshot()).toEqual(entry.snapshot);
      expect(entry.ram.every((value, i) => cpu.readByte(i) === value)).toBe(true);
      expect(cpu.stepMicro()).toEqual(entry.trace);
      expect(cpu.stepBack()).toBe(true);
    }
    expect(cpu.canStepBack).toBe(false);
    expect(cpu.stepBack()).toBe(false);
  });

  it('acota el historial y lo limpia al reiniciar o cargar', () => {
    const cpu = make('bucle: JMP bucle');
    for (let i = 0; i < MICRO_HISTORY_LIMIT + 10; i++) cpu.stepMicro();
    let count = 0;
    while (cpu.stepBack()) count++;
    expect(count).toBe(MICRO_HISTORY_LIMIT);
    cpu.stepMicro(); cpu.reset();
    expect(cpu.canStepBack).toBe(false);
    cpu.stepMicro();
    const program = assemble('HALT');
    if (!program.ok) throw new Error('HALT debe ensamblar');
    cpu.load(program.program);
    expect(cpu.canStepBack).toBe(false);
  });
});
