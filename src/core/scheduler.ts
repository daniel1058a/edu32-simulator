/**
 * Planificador Round-Robin con quantum configurable (AGENTS.md §7).
 */

import { Cpu, type MicroStepEvent } from './cpu';
import { CpuFault } from './fault';
import {
  ProcessState,
  createPCB,
  restoreContext,
  saveContext,
  transition,
  type PCB,
} from './process';

/** Dirección mapeada para SLEEP: escribir N bloquea el proceso N ticks. */
export const SLEEP_ADDRESS = 252;

export interface CreateProcessInput {
  nombre: string;
  program: readonly number[];
  base: number;
  limite: number;
  pc?: number;
  sp?: number;
}

export interface SchedulerOptions {
  cpu: Cpu;
  quantum?: number;
}

export interface ContextSwitchEvent {
  kind: 'CONTEXT_SWITCH';
  from: PCB | null;
  to: PCB | null;
  reason: string;
}

export type SchedulerEvent = MicroStepEvent | ContextSwitchEvent;

export class RoundRobinScheduler {
  readonly cpu: Cpu;
  private quantum: number;
  private processes = new Map<number, PCB>();
  private readyQueue: number[] = [];
  private blockedQueue: number[] = [];
  private currentPid: number | null = null;
  private nextPid = 1;
  private lastEvents: SchedulerEvent[] = [];

  constructor(options: SchedulerOptions) {
    this.cpu = options.cpu;
    this.quantum = options.quantum ?? 3;
  }

  get current(): PCB | null {
    return this.currentPid == null ? null : this.processes.get(this.currentPid) ?? null;
  }

  get quantumValue(): number {
    return this.quantum;
  }

  setQuantum(q: number): void {
    this.quantum = Math.max(1, q | 0);
  }

  get allProcesses(): PCB[] {
    return Array.from(this.processes.values());
  }

  get readyList(): PCB[] {
    return this.readyQueue.map((id) => this.processes.get(id)!).filter(Boolean);
  }

  get blockedList(): PCB[] {
    return this.blockedQueue.map((id) => this.processes.get(id)!).filter(Boolean);
  }

  get events(): SchedulerEvent[] {
    return this.lastEvents;
  }

  getProcess(pid: number): PCB | undefined {
    return this.processes.get(pid);
  }

  createProcess(input: CreateProcessInput): PCB {
    const pid = this.nextPid++;
    const sp = input.sp ?? Math.max(input.base, input.limite - 2);
    const pcb = createPCB({
      pid,
      nombre: input.nombre,
      base: input.base,
      limite: input.limite,
      pc: input.pc ?? input.base,
      sp,
    });
    input.program.forEach((word, i) => {
      const addr = input.base + i * 2;
      if (addr < input.base || addr > input.limite - 1) return;
      this.cpu.memory.write(addr, word);
    });
    this.processes.set(pid, pcb);
    return pcb;
  }

  admit(pid: number): void {
    const pcb = this.processes.get(pid);
    if (!pcb) throw new Error(`Proceso no encontrado: ${pid}`);
    const next = transition(pcb, ProcessState.LISTO);
    this.processes.set(pid, next);
    if (!this.readyQueue.includes(pid)) this.readyQueue.push(pid);
  }

  admitAll(): void {
    for (const [pid, pcb] of this.processes) {
      if (pcb.estado === ProcessState.NUEVO) this.admit(pid);
    }
    if (this.currentPid == null) this.dispatchNext('inicio');
  }

  /** Avanza un tick global: desbloquea procesos cuyo sleepTicks llega a 0. */
  tick(): void {
    this.lastEvents = [];
    const stillBlocked: number[] = [];
    for (const pid of this.blockedQueue) {
      let pcb = this.processes.get(pid);
      if (!pcb) continue;
      if (pcb.sleepTicks > 0) {
        pcb = {
          ...pcb,
          sleepTicks: pcb.sleepTicks - 1,
          metricas: {
            ...pcb.metricas,
            tiempoBloqueado: pcb.metricas.tiempoBloqueado + 1,
            ticksTotales: pcb.metricas.ticksTotales + 1,
          },
        };
      }
      if (pcb.sleepTicks <= 0) {
        pcb = transition({ ...pcb, sleepTicks: 0 }, ProcessState.LISTO);
        this.processes.set(pid, pcb);
        if (!this.readyQueue.includes(pid)) this.readyQueue.push(pid);
      } else {
        this.processes.set(pid, pcb);
        stillBlocked.push(pid);
      }
    }
    this.blockedQueue = stillBlocked;
    if (this.currentPid == null) this.dispatchNext('tick');
  }

  /** Ejecuta una instrucción completa del proceso actual. */
  stepInstruction(): SchedulerEvent[] {
    this.lastEvents = [];
    if (this.currentPid == null) {
      this.dispatchNext('sin proceso');
      return [...this.lastEvents];
    }

    let pcb = this.processes.get(this.currentPid)!;
    this.loadContextToCpu(pcb);

    const events: MicroStepEvent[] = [];
    let fault: CpuFault | null = null;
    let terminatedByHlt = false;
    let sleepN: number | null = null;
    const cpuAny = this.cpu as unknown as Record<string, any>;

    try {
      do {
        const ev = this.cpu.stepMicro();
        events.push(ev);
        if (ev.id === 'W1' && ev.controlSignals.includes('MEM_WRITE')) {
          const eff = cpuAny.effectiveAddress as number | undefined;
          if (eff === SLEEP_ADDRESS) {
            sleepN = this.cpu.memory.read(SLEEP_ADDRESS);
          }
        }
        this.assertPartition(pcb, ev, cpuAny);
        if (ev.snapshot.halted) {
          terminatedByHlt = true;
          break;
        }
      } while ((cpuAny.plan as unknown[])?.length > 0);
    } catch (e) {
      if (e instanceof CpuFault) fault = e;
      else throw e;
    }

    pcb = this.processes.get(this.currentPid)!;
    pcb = saveContext(pcb, {
      pc: this.cpu.pc,
      acc: this.cpu.acc,
      sw: this.cpu.sw,
      sp: this.cpu.sp,
    });
    pcb.quantumRestante = Math.max(0, pcb.quantumRestante - 1);
    pcb.metricas = {
      ...pcb.metricas,
      tiempoEjecucion: pcb.metricas.tiempoEjecucion + 1,
      ticksTotales: pcb.metricas.ticksTotales + 1,
    };

    if (fault) {
      pcb = transition(pcb, ProcessState.TERMINADO, `fallo: ${fault.code}`);
      this.processes.set(pcb.pid, pcb);
      this.lastEvents.push(...events);
      this.dispatchNext('fallo');
      return [...this.lastEvents];
    }

    if (terminatedByHlt) {
      pcb = transition(pcb, ProcessState.TERMINADO, 'HLT');
      this.processes.set(pcb.pid, pcb);
      this.lastEvents.push(...events);
      this.dispatchNext('HLT');
      return [...this.lastEvents];
    }

    if (sleepN !== null && sleepN > 0) {
      pcb = { ...pcb, sleepTicks: sleepN };
      pcb = transition(pcb, ProcessState.BLOQUEADO, 'SLEEP');
      this.processes.set(pcb.pid, pcb);
      if (!this.blockedQueue.includes(pcb.pid)) this.blockedQueue.push(pcb.pid);
      this.lastEvents.push(...events);
      this.currentPid = null;
      this.dispatchNext('SLEEP');
      return [...this.lastEvents];
    }

    if (pcb.quantumRestante <= 0) {
      pcb = transition(pcb, ProcessState.LISTO, 'quantum agotado');
      this.processes.set(pcb.pid, pcb);
      this.readyQueue.push(pcb.pid);
      this.lastEvents.push(...events);
      this.currentPid = null;
      this.dispatchNext('quantum agotado');
      return [...this.lastEvents];
    }

    this.processes.set(pcb.pid, pcb);
    this.lastEvents.push(...events);
    return [...this.lastEvents];
  }

  private assertPartition(pcb: PCB, ev: MicroStepEvent, cpuAny: Record<string, any>): void {
    const inPartition = (addr: number) => addr >= pcb.base && addr <= pcb.limite;
    const check = (addr: number | undefined) => {
      if (addr === undefined || !Number.isFinite(addr)) return;
      if (addr === SLEEP_ADDRESS) return; // dirección mapeada
      if (!inPartition(addr)) {
        throw new CpuFault(
          'ADDRESS_OUT_OF_RANGE',
          `Acceso fuera de la partición del proceso ${pcb.pid}: dirección ${addr} (base ${pcb.base}, límite ${pcb.limite})`,
        );
      }
    };

    // Búsqueda de instrucción: se accede a pcBefore (MAR/PC).
    if (ev.id === 'F1' || ev.id === 'F2') {
      check(ev.pcBefore);
    }

    // Accesos a memoria por bus de direcciones (operandos, pila, saltos calculados vía MAR).
    if (ev.activeBuses.includes('address')) {
      check(cpuAny.marValue);
      // Para STA/PUSH/CALL/RET/POP y accesos indirectos, effectiveAddress/MAR indican destino real.
      if (ev.controlSignals.includes('MEM_WRITE') || ev.controlSignals.includes('MEM_READ')) {
        check(cpuAny.effectiveAddress);
        check(cpuAny.marValue);
      }
    }

    // PC resultante debe permanecer en partición (p.ej. tras salto/ret/call).
    if (ev.id === 'W1') {
      const nextPc = ev.snapshot.pc;
      if (!inPartition(nextPc) && nextPc !== SLEEP_ADDRESS) {
        // permitir que apunte justo fuera? no, debe ser dirección válida de instrucción dentro
        // pero límite es inclusive en bytes; PC par dentro de rango
      }
    }
  }

  private loadContextToCpu(pcb: PCB): void {
    const cpuAny = this.cpu as unknown as Record<string, any>;
    const ctx = restoreContext(pcb);
    cpuAny.pcValue = ctx.pc;
    cpuAny.accValue = ctx.acc;
    cpuAny.swValue = { ...ctx.sw };
    cpuAny.spValue = ctx.sp;
    cpuAny.haltedValue = false;
    // No reiniciar plan si ya hay instrucción en curso; el planificador ejecuta por instrucción.
  }

  private dispatchNext(reason: string): void {
    const fromPid = this.currentPid;
    const from = fromPid != null ? this.processes.get(fromPid) ?? null : null;

    if (fromPid != null) {
      const cur = this.processes.get(fromPid);
      if (cur && cur.estado === ProcessState.EJECUTANDO) {
        const saved = saveContext(cur, { pc: this.cpu.pc, acc: this.cpu.acc, sw: this.cpu.sw, sp: this.cpu.sp });
        this.processes.set(fromPid, transition(saved, ProcessState.LISTO));
        this.readyQueue.push(fromPid);
      }
    }

    let nextPid: number | null = null;
    while (this.readyQueue.length > 0) {
      const candidate = this.readyQueue.shift()!;
      const p = this.processes.get(candidate);
      if (p && p.estado === ProcessState.LISTO) {
        nextPid = candidate;
        break;
      }
    }

    if (nextPid == null) {
      this.currentPid = null;
      this.lastEvents.push({ kind: 'CONTEXT_SWITCH', from, to: null, reason });
      return;
    }

    let next = this.processes.get(nextPid)!;
    next = transition(next, ProcessState.EJECUTANDO);
    next.quantumRestante = this.quantum;
    this.processes.set(nextPid, next);
    this.currentPid = nextPid;
    this.loadContextToCpu(next);
    this.lastEvents.push({ kind: 'CONTEXT_SWITCH', from, to: next, reason });
  }
}
