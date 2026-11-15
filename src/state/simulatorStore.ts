/**
 * EDU-32 — Store de estado del simulador.
 *
 * Reglas de arquitectura:
 * - TypeScript puro: no importa React ni usa APIs del DOM.
 * - No reimplementa lógica de CPU: solo orquesta `assemble()` y `CPU`.
 * - Toda la decodificación y las señales vienen de `src/core/`.
 *
 * Patrón propio `getState` / `subscribe` / `dispatch`, sin librerías externas.
 */

import {
  assemble,
  type AssemblerError,
  type Program,
} from '../core/assembler';
import {
  CPU,
  type CpuFault,
  type CpuFlags,
  type CpuPhase,
  type CpuStatus,
  type StepTrace,
} from '../core/cpu';
import { MEM_SIZE } from '../core/isa';

/** Programa de referencia de docs/ISA.md §11 (factorial de 5). */
export const DEFAULT_SOURCE = `.text
        LI    R1, 5         ; n
        LI    R2, 1         ; acumulador
loop:   CMPI  R1, 1
        BLE   fin
        MUL   R2, R2, R1
        ADDI  R1, R1, -1
        JMP   loop
fin:    HALT                ; resultado: R2 = 120
`;

/** Tamaño de la ventana de memoria que la UI mostrará (bytes). */
export const MEM_WINDOW_SIZE = 256;

/** Snapshot inmutable de los registros y estado de la CPU. */
export interface CpuSnapshot {
  registers: readonly number[];
  pc: number;
  sp: number;
  ir: number;
  flags: CpuFlags;
  phase: CpuPhase;
  status: CpuStatus;
  fault: CpuFault | null;
  instructionCount: number;
}

/** Estado completo del simulador. */
export interface SimulatorState extends CpuSnapshot {
  /** Texto fuente editable por el usuario. */
  source: string;
  /** Programa cargado en la CPU, o null si nunca se ensambló con éxito. */
  program: Program | null;
  assembleErrors: AssemblerError[];
  /**
   * Dirección (PC) de la instrucción en curso. Se captura antes del FETCH,
   * porque después el PC ya apunta a la siguiente instrucción.
   */
  currentInstructionAddress: number | null;
  /** Trazas de la instrucción en curso; se vacía al empezar otra. */
  currentTraces: StepTrace[];
  lastTrace: StepTrace | null;
  /** Última traza con ALU vista (se conserva hasta que haya otra). */
  lastAlu: StepTrace['alu'] | null;
  /** Último acceso a memoria visto; persiste entre instrucciones. */
  lastMemAccess: StepTrace['memAccess'] | null;
  /** Último `regWrites` no vacío visto; se conserva hasta que haya otro. */
  lastRegWrites: NonNullable<StepTrace['regWrites']> | null;
  /** Flags antes de la última fase/instrucción. */
  previousFlags: CpuFlags | null;
  /** Registros antes de la última fase/instrucción. */
  previousRegisters: readonly number[] | null;
  /** Registros leídos en DECODE, derivados de `decoded`. */
  readRegs: number[];
  /** Inicio de la ventana de 256 bytes; múltiplo de 256. */
  memWindowBase: number;
}

/** Acciones que entiende `dispatch()`. */
export type SimulatorAction =
  | { type: 'setSource'; source: string }
  | { type: 'assembleSource' }
  | { type: 'stepPhase' }
  | { type: 'stepInstruction' }
  | { type: 'reset' }
  | { type: 'setMemWindowBase'; address: number };

export type SimulatorListener = (state: SimulatorState) => void;

/** API pública del store. */
export interface SimulatorStore {
  getState(): SimulatorState;
  subscribe(listener: SimulatorListener): () => void;
  dispatch(action: SimulatorAction): void;

  setSource(source: string): void;
  assembleSource(): void;
  stepPhase(): void;
  stepInstruction(): void;
  reset(): void;
  setMemWindowBase(address: number): void;
}

type TrackingState = Pick<
  SimulatorState,
  | 'currentInstructionAddress'
  | 'currentTraces'
  | 'lastTrace'
  | 'lastAlu'
  | 'lastMemAccess'
  | 'lastRegWrites'
  | 'previousFlags'
  | 'previousRegisters'
  | 'readRegs'
>;

/** Estado de seguimiento tras cargar o reiniciar un programa. */
function emptyTracking(): TrackingState {
  return {
    currentInstructionAddress: null,
    currentTraces: [],
    lastTrace: null,
    lastAlu: null,
    lastMemAccess: null,
    lastRegWrites: null,
    previousFlags: null,
    previousRegisters: null,
    readRegs: [],
  };
}

function snapshotCpu(cpu: CPU): CpuSnapshot {
  return {
    registers: cpu.registers,
    pc: cpu.pc,
    sp: cpu.sp,
    ir: cpu.ir,
    flags: cpu.flags,
    phase: cpu.phase,
    status: cpu.status,
    fault: cpu.fault,
    instructionCount: cpu.instructionCount,
  };
}

/**
 * Registros que la instrucción decodificada referencia. Para formato R se
 * incluyen `rd`, `rs1` y `rs2`; para I, `rd` y `rs1`; J no usa registros.
 */
function registersReadBy(
  decoded: NonNullable<StepTrace['decoded']>,
): number[] {
  const indices: number[] = [];
  const add = (index: number | undefined): void => {
    if (index !== undefined && !indices.includes(index)) indices.push(index);
  };

  if (decoded.fmt === 'R') {
    add(decoded.rd);
    add(decoded.rs1);
    add(decoded.rs2);
  } else if (decoded.fmt === 'I') {
    add(decoded.rd);
    add(decoded.rs1);
  }

  return indices;
}

/** Añade una traza al seguimiento sin perder los últimos valores vistos. */
function applyTrace(
  state: SimulatorState,
  trace: StepTrace,
): SimulatorState {
  const next: SimulatorState = {
    ...state,
    currentTraces: [...state.currentTraces, trace],
    lastTrace: trace,
  };

  if (trace.alu) next.lastAlu = trace.alu;
  if (trace.memAccess) next.lastMemAccess = trace.memAccess;
  if (trace.regWrites && trace.regWrites.length > 0) {
    next.lastRegWrites = trace.regWrites;
  }
  if (trace.phase === 'DECODE' && trace.decoded) {
    next.readRegs = registersReadBy(trace.decoded);
  }

  return next;
}

/** Redondea una dirección a múltiplo de 256 y la mantiene dentro de memoria. */
function normalizeMemWindowBase(address: number): number {
  if (!Number.isFinite(address)) return 0;
  const maxBase = MEM_SIZE - MEM_WINDOW_SIZE;
  const clamped = Math.min(Math.max(Math.floor(address), 0), maxBase);
  return clamped - (clamped % MEM_WINDOW_SIZE);
}

/**
 * Crea un store independiente con su propia CPU.
 *
 * El estado inicial no tiene programa cargado: `stepPhase()` y
 * `stepInstruction()` no hacen nada hasta que `assembleSource()` tenga éxito.
 */
export function createSimulatorStore(
  initialSource: string = DEFAULT_SOURCE,
): SimulatorStore {
  const cpu = new CPU();
  const listeners = new Set<SimulatorListener>();

  let state: SimulatorState = {
    source: initialSource,
    program: null,
    assembleErrors: [],
    ...snapshotCpu(cpu),
    ...emptyTracking(),
    memWindowBase: 0x0000,
  };

  const getState = (): SimulatorState => state;

  function commit(next: SimulatorState): void {
    state = next;
    for (const listener of [...listeners]) listener(state);
  }

  function subscribe(listener: SimulatorListener): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }

  function setSource(source: string): void {
    if (state.source === source) return;
    commit({ ...state, source });
  }

  function assembleSource(): void {
    const result = assemble(state.source);

    if (!result.ok) {
      // La CPU y el programa anterior permanecen intactos.
      commit({ ...state, assembleErrors: [...result.errors] });
      return;
    }

    cpu.load(result.program);
    commit({
      ...state,
      program: result.program,
      assembleErrors: [],
      ...snapshotCpu(cpu),
      ...emptyTracking(),
    });
  }

  /** Prepara el seguimiento cuando la CPU empieza una instrucción nueva. */
  function beginInstructionIfNeeded(): SimulatorState {
    if (cpu.phase !== 'FETCH') return state;
    return {
      ...state,
      currentInstructionAddress: cpu.pc,
      currentTraces: [],
    };
  }

  function stepPhase(): void {
    if (!state.program || cpu.status !== 'RUNNING') return;

    const draft = beginInstructionIfNeeded();
    const previousFlags = cpu.flags;
    const previousRegisters = cpu.registers;
    const trace = cpu.step();

    let next = applyTrace(
      { ...draft, previousFlags, previousRegisters },
      trace,
    );
    next = { ...next, ...snapshotCpu(cpu) };
    commit(next);
  }

  function stepInstruction(): void {
    if (!state.program || cpu.status !== 'RUNNING') return;

    const draft = beginInstructionIfNeeded();
    const previousFlags = cpu.flags;
    const previousRegisters = cpu.registers;
    const traces = cpu.stepInstruction();

    let next: SimulatorState = {
      ...draft,
      previousFlags,
      previousRegisters,
    };
    for (const trace of traces) {
      next = applyTrace(next, trace);
    }
    next = { ...next, ...snapshotCpu(cpu) };
    commit(next);
  }

  function reset(): void {
    if (!state.program) return;

    cpu.reset();
    commit({
      ...state,
      ...snapshotCpu(cpu),
      ...emptyTracking(),
    });
  }

  function setMemWindowBase(address: number): void {
    const base = normalizeMemWindowBase(address);
    if (base === state.memWindowBase) return;
    commit({ ...state, memWindowBase: base });
  }

  function dispatch(action: SimulatorAction): void {
    switch (action.type) {
      case 'setSource':
        setSource(action.source);
        return;
      case 'assembleSource':
        assembleSource();
        return;
      case 'stepPhase':
        stepPhase();
        return;
      case 'stepInstruction':
        stepInstruction();
        return;
      case 'reset':
        reset();
        return;
      case 'setMemWindowBase':
        setMemWindowBase(action.address);
        return;
    }
  }

  return {
    getState,
    subscribe,
    dispatch,
    setSource,
    assembleSource,
    stepPhase,
    stepInstruction,
    reset,
    setMemWindowBase,
  };
}
