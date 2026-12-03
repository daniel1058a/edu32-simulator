import { describe, expect, it } from 'vitest';
import { observeAlu, observeFullAdder } from '../src/components/edu32/circuitObservation';
import { advanceFrame, captureFrame } from '../src/components/edu32/simulatorView';
import { assemble } from '../src/core/edu32/assembler';
import { CPU } from '../src/core/edu32/cpu';
import { dFlipFlopEvaluator, fullAdderEvaluator } from '../src/core/edu32/referenceCircuits';
import factorial from '../src/examples/edu32-factorial.asm?raw';

function cpuFor(source: string) {
  const assembled = assemble(source);
  if (!assembled.ok) throw new Error(JSON.stringify(assembled.errors));
  return new CPU(assembled.program);
}

describe('capturas y circuitos en la ejecución EDU-32', () => {
  it('conserva la operación de E1 y añade las banderas confirmadas al llegar a W1', () => {
    const cpu = cpuFor('ADD R1, R0, R0\nHALT');
    let frame = captureFrame(cpu);
    for (let i = 0; i < 6; i++) frame = advanceFrame(cpu, frame);
    expect(observeAlu(frame)).toBeNull();
    frame = advanceFrame(cpu, frame);
    expect(observeAlu(frame)).toMatchObject({
      operation: 'ADD', sequence: 7, a: 0, b: 0, before: { Z: false }, expected: { result: 0, flags: { Z: true } },
    });
    expect(observeAlu(frame)?.committed).toBeUndefined();
    frame = advanceFrame(cpu, frame);
    expect(observeAlu(frame)).toMatchObject({ sequence: 7, committed: { Z: true } });
  });

  it('recupera los operandos de D2 si la división por cero no emite una salida de ALU', () => {
    const cpu = cpuFor('LI R1, -7\nDIV R2, R1, R0\nHALT');
    let frame = captureFrame(cpu);
    while (frame.status === 'RUNNING') frame = advanceFrame(cpu, frame);
    expect(observeAlu(frame)).toMatchObject({ operation: 'DIV', a: 0xfffffff9, b: 0, expected: { fault: 'DIV_BY_ZERO' } });
    expect(frame.last?.alu).toBeUndefined();
  });

  it('encadena estados anteriores/posteriores, conserva transferencias y distingue fase y sesión', () => {
    const cpu = cpuFor('ADDI R1, R0, -1\nHALT');
    const initial = captureFrame(cpu);
    let frame = initial;
    for (let i = 1; i <= 8; i++) {
      const previous = cpu.snapshot();
      frame = advanceFrame(cpu, frame);
      expect(frame.before).toEqual(previous);
      expect(frame.last?.after).toEqual(cpu.snapshot());
      expect(frame.sequence).toBe(i);
      if (i === 4) {
        expect(frame.last?.phase).toBe('FETCH');
        expect(frame.phase).toBe('DECODE');
        expect(frame.last?.transfers).toContainEqual({ path: 'increment-pc', value: 4 });
        expect(frame.last?.signals).toContainEqual({
          id: 'increment-pc', path: 'increment-pc', direction: 'transfer', kind: 'address',
          reading: { type: 'bits', width: 32, value: 4 },
        });
      }
      if (i === 6) {
        expect(frame.last?.signals).toContainEqual({
          id: 'immediate-mux', path: 'immediate-mux', direction: 'transfer', kind: 'data',
          reading: { type: 'bits', width: 18, value: 0x3ffff },
        });
      }
    }
    expect(frame.before?.registers[1]).toBe(0);
    expect(frame.registers[1]).toBe(0xffffffff);
    cpu.reset();
    const reset = captureFrame(cpu);
    expect(reset.session).toBe(initial.session + 1);
    expect(reset.sequence).toBe(0);
    expect(frame.registers[1]).toBe(0xffffffff);
    expect(reset.before).toBeNull();
  });

  it('contrasta el bit 0 del sumador en ADD y ADDI con los resultados reales del motor', () => {
    const cpu = cpuFor('LI R2, 7\nLI R3, 5\nADD R1, R2, R3\nADDI R1, R1, -1\nMUL R1, R1, R3\nHALT');
    let frame = captureFrame(cpu);
    const observed = new Map<string, ReturnType<typeof observeFullAdder>>();
    while (cpu.status === 'RUNNING') {
      frame = advanceFrame(cpu, frame);
      const observation = observeFullAdder(frame);
      if (!observation) continue;
      expect(fullAdderEvaluator.evaluate(observation.inputs).outputs).toEqual(observation.outputs);
      observed.set(observation.mnemonic, observation);
    }
    expect(observed.get('ADD')).toMatchObject({ inputs: { A: 1, B: 1, Cin: 0 }, outputs: { Sum: 0, Cout: 1 } });
    expect(observed.get('ADDI')).toMatchObject({ inputs: { A: 0, B: 1, Cin: 0 }, outputs: { Sum: 1, Cout: 0 } });
    expect(observed.has('MUL')).toBe(false);
  });

  it('identifica el reloj y los operandos ausentes sin publicar valores ficticios', () => {
    const cpu = cpuFor('NOT R1, R0\nHALT');
    let frame = captureFrame(cpu);
    for (let i = 0; i < 7; i++) frame = advanceFrame(cpu, frame);
    expect(frame.last?.signals).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: 'ALU.B', reading: expect.objectContaining({ type: 'unavailable' }) }),
      expect.objectContaining({ id: 'CLK', kind: 'clock', reading: expect.objectContaining({ type: 'unavailable' }) }),
    ]));
    expect(observeFullAdder(frame)).toBeNull();
  });

  it('reproduce el factorial en 200 micropasos y mantiene aislado el laboratorio', () => {
    const cpu = cpuFor(factorial);
    let frame = captureFrame(cpu);
    const controlCpu = cpuFor(factorial);
    let controlFrame = captureFrame(controlCpu);
    while (cpu.status === 'RUNNING') {
      frame = advanceFrame(cpu, frame);
      controlFrame = advanceFrame(controlCpu, controlFrame);
      if (frame.sequence === 42) {
        const before = cpu.snapshot();
        const word = cpu.readWord(0);
        const storage = dFlipFlopEvaluator.initialStorage();
        expect(dFlipFlopEvaluator.evaluate({ D: 1 }, storage, true).outputs.Q).toBe(1);
        expect(fullAdderEvaluator.evaluate({ A: 1, B: 1, Cin: 1 }).outputs).toEqual({ Sum: 1, Cout: 1 });
        expect(cpu.snapshot()).toEqual(before);
        expect(cpu.readWord(0)).toBe(word);
      }
      expect(frame.last).toEqual(controlFrame.last);
    }
    expect(frame).toMatchObject({ status: 'HALTED', sequence: 200, instructions: 25, pc: 0x20 });
    expect(frame.registers[2]).toBe(120);
    const halted = cpu.stepMicro();
    expect(halted.before).toEqual(halted.after);
    expect(halted.after.sequence).toBe(200);
  });
});
