import { describe, expect, it } from 'vitest';
import { Cpu } from '../src/core/cpu';
import { ProcessState } from '../src/core/process';
import { RoundRobinScheduler, SLEEP_ADDRESS } from '../src/core/scheduler';
import { assemble } from '../src/core/assembler';

function words(source: string): number[] {
  const res = assemble(source);
  if (Array.isArray(res)) throw new Error('ensamblado fallido');
  return [...res.words];
}

describe('scheduler: Round-Robin', () => {
  it('alterna entre 3 procesos según el quantum', () => {
    const cpu = new Cpu();
    const sched = new RoundRobinScheduler({ cpu, quantum: 1 });
    const p1 = sched.createProcess({ nombre: 'P1', program: words('NOP\nHLT'), base: 0, limite: 63 });
    const p2 = sched.createProcess({ nombre: 'P2', program: words('NOP\nHLT'), base: 64, limite: 127 });
    const p3 = sched.createProcess({ nombre: 'P3', program: words('NOP\nHLT'), base: 128, limite: 191 });
    sched.admitAll();

    expect(sched.current?.pid).toBe(p1.pid);
    sched.stepInstruction(); // P1 ejecuta 1 instrucción, quantum agota -> cambio
    expect(sched.current?.pid).toBe(p2.pid);
    sched.stepInstruction();
    expect(sched.current?.pid).toBe(p3.pid);
    sched.stepInstruction();
    // vuelve a P1 si sigue listo
    const current = sched.current?.pid;
    expect([p1.pid, undefined]).toContain(current);
  });

  it('restaura exactamente pc, acc, sw y sp al reanudar un proceso', () => {
    const cpu = new Cpu();
    const sched = new RoundRobinScheduler({ cpu, quantum: 1 });
    // P1 modifica registros; P2 distinto
    const p1 = sched.createProcess({
      nombre: 'P1',
      program: words('LDA #5\nADD #2\nHLT'),
      base: 0,
      limite: 63,
    });
    const p2 = sched.createProcess({
      nombre: 'P2',
      program: words('LDA #1\nHLT'),
      base: 64,
      limite: 127,
    });
    sched.admitAll();

    // Ejecuta 1 instrucción de P1: LDA #5
    sched.stepInstruction();
    const pcb1 = sched.getProcess(p1.pid)!;
    expect(pcb1.estado).toBe(ProcessState.LISTO);
    expect(pcb1.pc).toBe(2);
    expect(pcb1.acc).toBe(5);
    expect(pcb1.sw).toEqual({ z: 0, n: 0, c: 0, v: 0 });
    const sp1 = pcb1.sp;

    // Corre P2
    sched.stepInstruction();
    const pcb2 = sched.getProcess(p2.pid)!;
    expect(pcb2.acc).toBe(1);

    // Vuelve a P1 y ejecuta siguiente instrucción (ADD #2) con contexto restaurado
    // avanzar hasta que P1 sea actual
    let guard = 10;
    while (sched.current?.pid !== p1.pid && guard-- > 0) {
      if (sched.current) sched.stepInstruction();
      else sched.tick();
    }
    expect(sched.current?.pid).toBe(p1.pid);
    expect(cpu.pc).toBe(pcb1.pc);
    expect(cpu.acc).toBe(5);
    expect(cpu.sp).toBe(sp1);
    sched.stepInstruction();
    const pcb1After = sched.getProcess(p1.pid)!;
    expect(pcb1After.acc).toBe(7);
  });

  it('marca TERMINADO un proceso que se sale de su partición', () => {
    const cpu = new Cpu();
    const sched = new RoundRobinScheduler({ cpu, quantum: 5 });
    // Programa intenta leer fuera del límite de la partición (base 0, limite 3 bytes -> solo dir 0,2 válidas como relativas? depende)
    // Usamos acceso absoluto fuera de partición: LDA 200 con partición pequeña
    const p = sched.createProcess({
      nombre: 'Fuera',
      program: words('LDA 200\nHLT'),
      base: 0,
      limite: 15,
    });
    sched.admitAll();
    sched.stepInstruction();
    const pcb = sched.getProcess(p.pid)!;
    expect(pcb.estado).toBe(ProcessState.TERMINADO);
  });

  it('bloquea al escribir en SLEEP y desbloquea tras N ticks', () => {
    const cpu = new Cpu();
    const sched = new RoundRobinScheduler({ cpu, quantum: 5 });
    // Escribe N en SLEEP_ADDRESS: LDA #2; STA SLEEP_ADDRESS; HLT
    const sleepAddr = SLEEP_ADDRESS;
    const program = words(`LDA #2\nSTA ${sleepAddr}\nNOP\nHLT`);
    const p = sched.createProcess({ nombre: 'Dormilon', program, base: 0, limite: 127 });
    sched.admitAll();

    // LDA #2
    sched.stepInstruction();
    expect(sched.getProcess(p.pid)!.estado).toBe(ProcessState.EJECUTANDO);
    // STA SLEEP -> bloquea 2 ticks
    sched.stepInstruction();
    const blocked = sched.getProcess(p.pid)!;
    expect(blocked.estado).toBe(ProcessState.BLOQUEADO);

    sched.tick();
    expect(sched.getProcess(p.pid)!.estado).toBe(ProcessState.BLOQUEADO);
    sched.tick();
    expect([ProcessState.LISTO, ProcessState.EJECUTANDO]).toContain(
      sched.getProcess(p.pid)!.estado,
    );
  });
});
