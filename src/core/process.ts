/**
 * Procesos (AGENTS.md §7): PCB, estados y transiciones permitidas.
 */

import type { SwFlags } from './isa';

/** Estados de un proceso. */
export enum ProcessState {
  NUEVO = 'NUEVO',
  LISTO = 'LISTO',
  EJECUTANDO = 'EJECUTANDO',
  BLOQUEADO = 'BLOQUEADO',
  TERMINADO = 'TERMINADO',
}

/** Métricas de tiempo de un proceso. */
export interface ProcessMetrics {
  tiempoEspera: number;
  tiempoEjecucion: number;
  tiempoBloqueado: number;
  ticksTotales: number;
}

/** Bloque de control de proceso. */
export interface PCB {
  pid: number;
  nombre: string;
  estado: ProcessState;
  pc: number;
  acc: number;
  sw: SwFlags;
  sp: number;
  base: number;
  limite: number;
  quantumRestante: number;
  motivoEspera: string | null;
  metricas: ProcessMetrics;
  /** Ticks restantes de bloqueo por SLEEP (interno del planificador). */
  sleepTicks: number;
}

export interface CreatePCBInput {
  pid: number;
  nombre: string;
  base: number;
  limite: number;
  pc: number;
  sp: number;
  acc?: number;
  sw?: SwFlags;
  quantumRestante?: number;
}

const VALID_TRANSITIONS: Readonly<Record<ProcessState, readonly ProcessState[]>> = {
  [ProcessState.NUEVO]: [ProcessState.LISTO],
  [ProcessState.LISTO]: [ProcessState.EJECUTANDO],
  [ProcessState.EJECUTANDO]: [
    ProcessState.LISTO,
    ProcessState.BLOQUEADO,
    ProcessState.TERMINADO,
  ],
  [ProcessState.BLOQUEADO]: [ProcessState.LISTO],
  [ProcessState.TERMINADO]: [],
};

/** Crea un PCB en estado NUEVO con métricas en cero. */
export function createPCB(input: CreatePCBInput): PCB {
  return {
    pid: input.pid,
    nombre: input.nombre,
    estado: ProcessState.NUEVO,
    pc: input.pc,
    acc: input.acc ?? 0,
    sw: input.sw ? { ...input.sw } : { z: 0, n: 0, c: 0, v: 0 },
    sp: input.sp,
    base: input.base,
    limite: input.limite,
    quantumRestante: input.quantumRestante ?? 0,
    motivoEspera: null,
    metricas: {
      tiempoEspera: 0,
      tiempoEjecucion: 0,
      tiempoBloqueado: 0,
      ticksTotales: 0,
    },
    sleepTicks: 0,
  };
}

/** Cambia el estado del PCB validando la transición. Lanza Error si es inválida. */
export function transition(pcb: PCB, next: ProcessState, motivo?: string): PCB {
  const allowed = VALID_TRANSITIONS[pcb.estado];
  if (!allowed.includes(next)) {
    throw new Error(
      `Transición de estado inválida: ${pcb.estado} -> ${next}`,
    );
  }

  const updated: PCB = {
    ...pcb,
    estado: next,
    sw: { ...pcb.sw },
    metricas: { ...pcb.metricas },
  };

  if (next === ProcessState.BLOQUEADO) {
    updated.motivoEspera = motivo ?? null;
  } else if (next === ProcessState.LISTO) {
    updated.motivoEspera = null;
    if (pcb.estado === ProcessState.BLOQUEADO) {
      updated.sleepTicks = 0;
    }
  } else if (next === ProcessState.TERMINADO) {
    updated.motivoEspera = motivo ?? pcb.motivoEspera;
  }

  return updated;
}

/** Guarda el contexto de la CPU en el PCB. */
export function saveContext(
  pcb: PCB,
  ctx: { pc: number; acc: number; sw: SwFlags; sp: number },
): PCB {
  return {
    ...pcb,
    pc: ctx.pc,
    acc: ctx.acc,
    sw: { ...ctx.sw },
    sp: ctx.sp,
    metricas: { ...pcb.metricas },
  };
}

/** Restaura el contexto del PCB hacia la CPU. */
export function restoreContext(pcb: PCB): { pc: number; acc: number; sw: SwFlags; sp: number } {
  return { pc: pcb.pc, acc: pcb.acc, sw: { ...pcb.sw }, sp: pcb.sp };
}
