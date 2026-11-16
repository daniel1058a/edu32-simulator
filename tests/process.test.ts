import { describe, expect, it } from 'vitest';
import {
  ProcessState,
  createPCB,
  transition,
  type PCB,
} from '../src/core/process';

function makePCB(overrides: Partial<PCB> = {}): PCB {
  return createPCB({
    pid: 1,
    nombre: 'P1',
    base: 0,
    limite: 64,
    pc: 0,
    sp: 62,
    ...overrides,
  });
}

describe('process: PCB y transiciones', () => {
  it('crea un PCB en estado NUEVO con métricas iniciales', () => {
    const pcb = makePCB();
    expect(pcb.pid).toBe(1);
    expect(pcb.nombre).toBe('P1');
    expect(pcb.estado).toBe(ProcessState.NUEVO);
    expect(pcb.pc).toBe(0);
    expect(pcb.acc).toBe(0);
    expect(pcb.sw).toEqual({ z: 0, n: 0, c: 0, v: 0 });
    expect(pcb.sp).toBe(62);
    expect(pcb.base).toBe(0);
    expect(pcb.limite).toBe(64);
    expect(pcb.quantumRestante).toBe(0);
    expect(pcb.motivoEspera).toBeNull();
    expect(pcb.metricas).toBeDefined();
  });

  it('permite las transiciones válidas', () => {
    let pcb = makePCB();
    pcb = transition(pcb, ProcessState.LISTO);
    expect(pcb.estado).toBe(ProcessState.LISTO);

    pcb = transition(pcb, ProcessState.EJECUTANDO);
    expect(pcb.estado).toBe(ProcessState.EJECUTANDO);

    pcb = transition(pcb, ProcessState.LISTO, 'quantum agotado');
    expect(pcb.estado).toBe(ProcessState.LISTO);

    pcb = transition(pcb, ProcessState.EJECUTANDO);
    pcb = transition(pcb, ProcessState.BLOQUEADO, 'SLEEP');
    expect(pcb.estado).toBe(ProcessState.BLOQUEADO);
    expect(pcb.motivoEspera).toBe('SLEEP');

    pcb = transition(pcb, ProcessState.LISTO);
    expect(pcb.estado).toBe(ProcessState.LISTO);
    expect(pcb.motivoEspera).toBeNull();

    pcb = transition(pcb, ProcessState.EJECUTANDO);
    pcb = transition(pcb, ProcessState.TERMINADO, 'HLT');
    expect(pcb.estado).toBe(ProcessState.TERMINADO);
  });

  it('permite EJECUTANDO -> TERMINADO por fallo', () => {
    let pcb = makePCB();
    pcb = transition(pcb, ProcessState.LISTO);
    pcb = transition(pcb, ProcessState.EJECUTANDO);
    pcb = transition(pcb, ProcessState.TERMINADO, 'fallo');
    expect(pcb.estado).toBe(ProcessState.TERMINADO);
  });

  it('rechaza transiciones inválidas', () => {
    const nuevo = makePCB();
    expect(() => transition(nuevo, ProcessState.EJECUTANDO)).toThrow();

    let listo = transition(makePCB(), ProcessState.LISTO);
    expect(() => transition(listo, ProcessState.TERMINADO)).toThrow();
    expect(() => transition(listo, ProcessState.BLOQUEADO)).toThrow();

    let ejecutando = transition(listo, ProcessState.EJECUTANDO);
    expect(() => transition(ejecutando, ProcessState.NUEVO)).toThrow();

    let bloqueado = transition(ejecutando, ProcessState.BLOQUEADO, 'SLEEP');
    expect(() => transition(bloqueado, ProcessState.EJECUTANDO)).toThrow();
    expect(() => transition(bloqueado, ProcessState.TERMINADO)).toThrow();

    let terminado = transition(
      transition(transition(makePCB(), ProcessState.LISTO), ProcessState.EJECUTANDO),
      ProcessState.TERMINADO,
      'HLT',
    );
    expect(() => transition(terminado, ProcessState.LISTO)).toThrow();
  });
});
