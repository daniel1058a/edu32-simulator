import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  type Dispatch,
  type ReactNode,
} from 'react';
import { microStepToDatapath } from '../adapters/microStepToDatapath';
import { assemble, type AssemblerError, type Program } from '../core/assembler';
import { Cpu, NO_ALU, SP_INITIAL, type MicroStepEvent } from '../core/cpu';
import { CpuFault } from '../core/fault';
import type { PCB, ProcessState } from '../core/process';
import { RoundRobinScheduler } from '../core/scheduler';
import type { DatapathState } from '../types/datapath';

import bucleContador from '../examples/bucle-contador.asm?raw';
import factorial5 from '../examples/factorial-5.asm?raw';
import sumaArreglo from '../examples/suma-arreglo.asm?raw';
import sumaSimple from '../examples/suma-simple.asm?raw';
import aluDesbordamiento from '../examples/alu-desbordamiento.asm?raw';
import aluAcarreo from '../examples/alu-acarreo.asm?raw';
import procesoCalculo from '../examples/proceso-calculo.asm?raw';
import procesoEspera from '../examples/proceso-espera.asm?raw';

/** Ejemplos precargados: 4 casos del capítulo 5, 2 de ALU y 2 de procesos. */
export const EXAMPLES: Readonly<Record<string, string>> = {
  'suma-simple': sumaSimple,
  'bucle-contador': bucleContador,
  'factorial-5': factorial5,
  'suma-arreglo': sumaArreglo,
  'alu-desbordamiento': aluDesbordamiento,
  'alu-acarreo': aluAcarreo,
  'proceso-calculo': procesoCalculo,
  'proceso-espera': procesoEspera,
};

/** Intervalo base del temporizador de ejecución (ms). */
export const RUN_BASE_INTERVAL_MS = 1000;

export interface SchedulerUiState {
  processes: PCB[];
  readyQueue: PCB[];
  currentPid: number | null;
  quantum: number;
  gantt: Array<{ pid: number; nombre: string; estado: ProcessState }>;
}

export interface CpuState {
  source: string;
  assembleResult: Program | AssemblerError[] | null;
  cpuSnapshot: ReturnType<Cpu['stepMicro']>['snapshot'] | Cpu['snapshot'];
  ramWords: number[];
  datapath: DatapathState;
  lastEvent: MicroStepEvent | null;
  errors: string[];
  speed: number;
  binaryMode: boolean;
  animations: boolean;
  running: boolean;
  halted: boolean;
  flowPending: boolean;
  stackInitial: number;
  scheduler: SchedulerUiState;
}

export interface CpuActions {
  setSource: (source: string) => void;
  setSpeed: (speed: number) => void;
  setBinaryMode: (value: boolean) => void;
  setAnimations: (value: boolean) => void;
  assemble: (source?: string) => Program | AssemblerError[] | null;
  stepMicro: () => void;
  stepInstruction: () => void;
  run: () => void;
  pause: () => void;
  reset: () => void;
  clearRam: () => void;
  loadExample: (name: string) => void;
  loadProgramFile: (source: string, name?: string) => void;
  setStackInitial: (value: number) => void;
  onFlowEnd: () => void;
  schedulerCreateFromExample: (name: string) => void;
  schedulerSetQuantum: (q: number) => void;
  schedulerStep: () => void;
  schedulerTick: () => void;
}

type StateAction =
  | { type: 'setSource'; source: string }
  | { type: 'setSpeed'; speed: number }
  | { type: 'setBinaryMode'; value: boolean }
  | { type: 'setAnimations'; value: boolean }
  | { type: 'setAssembleResult'; result: Program | AssemblerError[] | null }
  | { type: 'setErrors'; errors: string[] }
  | { type: 'applyEvent'; event: MicroStepEvent; ramWords: number[]; flowPending: boolean }
  | { type: 'sync'; snapshot: Cpu['snapshot']; halted: boolean; running?: boolean; ramWords: number[] }
  | { type: 'setRunning'; running: boolean }
  | { type: 'setHalted'; halted: boolean }
  | { type: 'setFlowPending'; flowPending: boolean }
  | { type: 'setStackInitial'; value: number }
  | { type: 'setScheduler'; scheduler: SchedulerUiState };

const CpuStateContext = createContext<CpuState | null>(null);
const CpuActionsContext = createContext<CpuActions | null>(null);
const CpuDispatchContext = createContext<Dispatch<StateAction> | null>(null);

let nextFlowId = 1;

function initialDatapath(cpu: Cpu, binaryMode: boolean, animations: boolean): DatapathState {
  const snap = cpu.snapshot;
  return {
    pc: snap.pc,
    ir: snap.irText,
    acc: snap.acc,
    sw: { ...snap.sw },
    aluA: 0,
    aluB: 0,
    aluOp: NO_ALU,
    controlSignals: [],
    activeBuses: [],
    flow: [],
    flowId: nextFlowId++,
    binaryMode,
    animations,
  };
}

function snapshotRam(cpu: Cpu): number[] {
  return Array.from(cpu.memory.words);
}

function formatFault(error: unknown): string {
  if (error instanceof CpuFault) {
    return `Error de ejecución (${error.code}): ${error.message}`;
  }
  if (error instanceof Error) {
    return error.message;
  }
  return 'Error desconocido';
}

function reducer(state: CpuState, action: StateAction): CpuState {
  switch (action.type) {
    case 'setSource':
      return { ...state, source: action.source };
    case 'setSpeed':
      return { ...state, speed: action.speed };
    case 'setBinaryMode': {
      const binaryMode = action.value;
      return {
        ...state,
        binaryMode,
        datapath: { ...state.datapath, binaryMode },
      };
    }
    case 'setAnimations': {
      const animations = action.value;
      return {
        ...state,
        animations,
        datapath: { ...state.datapath, animations },
      };
    }
    case 'setAssembleResult':
      return { ...state, assembleResult: action.result };
    case 'setErrors':
      return { ...state, errors: action.errors };
    case 'applyEvent':
      return {
        ...state,
        lastEvent: action.event,
        cpuSnapshot: action.event.snapshot,
        ramWords: action.ramWords,
        datapath: microStepToDatapath(action.event, {
          binaryMode: state.binaryMode,
          animations: state.animations,
        }),
        halted: action.event.snapshot.halted,
        running: action.event.snapshot.halted ? false : state.running,
        flowPending: action.flowPending,
      };
    case 'sync': {
      const running = action.running ?? state.running;
      const snap = action.snapshot;
      return {
        ...state,
        cpuSnapshot: snap,
        ramWords: action.ramWords,
        halted: action.halted,
        running: action.halted ? false : running,
        datapath: {
          pc: snap.pc,
          ir: snap.irText,
          acc: snap.acc,
          sw: { ...snap.sw },
          aluA: 0,
          aluB: 0,
          aluOp: NO_ALU,
          controlSignals: [],
          activeBuses: [],
          flow: [],
          flowId: nextFlowId++,
          binaryMode: state.binaryMode,
          animations: state.animations,
        },
      };
    }
    case 'setRunning':
      return { ...state, running: state.halted ? false : action.running };
    case 'setHalted':
      return { ...state, halted: action.halted, running: action.halted ? false : state.running };
    case 'setFlowPending':
      return { ...state, flowPending: action.flowPending };
    case 'setStackInitial':
      return { ...state, stackInitial: action.value };
    case 'setScheduler':
      return { ...state, scheduler: action.scheduler };
    default:
      return state;
  }
}

export function CPUProvider({ children }: { children: ReactNode }) {
  const cpuRef = useRef(new Cpu());
  const schedulerRef = useRef<RoundRobinScheduler | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const runningRef = useRef(false);



  const [state, dispatch] = useReducer(reducer, undefined, () => {
    const cpu = cpuRef.current;
    return {
      source: '',
      assembleResult: null,
      cpuSnapshot: cpu.snapshot,
      ramWords: snapshotRam(cpu),
      datapath: initialDatapath(cpu, false, true),
      lastEvent: null,
      errors: [],
      speed: 1,
      binaryMode: false,
      animations: true,
      running: false,
      halted: false,
      flowPending: false,
      stackInitial: SP_INITIAL,
      scheduler: { processes: [], readyQueue: [], currentPid: null, quantum: 3, gantt: [] },
    };
  });

  const stateRef = useRef(state);
  stateRef.current = state;

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const pause = useCallback(() => {
    runningRef.current = false;
    clearTimer();
    dispatch({ type: 'setRunning', running: false });
  }, [clearTimer]);

  const doStepMicro = useCallback((advanceRun: boolean) => {
    const cpu = cpuRef.current;
    if (cpu.halted) {
      runningRef.current = false;
      dispatch({ type: 'setHalted', halted: true });
      dispatch({ type: 'setFlowPending', flowPending: false });
      return;
    }
    if (stateRef.current.flowPending) return;
    try {
      const event = cpu.stepMicro();
      const needsFlow = stateRef.current.animations; // flujo/anims controlados en datapath; se espera onFlowEnd
      dispatch({ type: 'applyEvent', event, ramWords: snapshotRam(cpu), flowPending: needsFlow });
      if (event.snapshot.halted) {
        runningRef.current = false;
      }
      if (!needsFlow && advanceRun && runningRef.current && !event.snapshot.halted) {
        // sin animación, encadenar siguiente
        setTimeout(() => {
          if (runningRef.current) doStepMicro(true);
        }, 0);
      }
    } catch (error) {
      runningRef.current = false;
      clearTimer();
      dispatch({ type: 'setErrors', errors: [formatFault(error)] });
      dispatch({ type: 'setRunning', running: false });
      dispatch({ type: 'setFlowPending', flowPending: false });
    }
  }, [clearTimer]);

  const stepMicro = useCallback(() => {
    pause();
    if (stateRef.current.flowPending) return;
    doStepMicro(false);
  }, [pause, doStepMicro]);

  const run = useCallback(() => {
    const cpu = cpuRef.current;
    if (cpu.halted || runningRef.current || stateRef.current.flowPending) return;
    runningRef.current = true;
    dispatch({ type: 'setRunning', running: true });
    clearTimer();
    doStepMicro(true);
  }, [clearTimer, doStepMicro]);

  const onFlowEnd = useCallback(() => {
    dispatch({ type: 'setFlowPending', flowPending: false });
    if (runningRef.current && !cpuRef.current.halted) {
      // avanzar al siguiente micropaso cuando termina el flujo
      setTimeout(() => {
        if (runningRef.current) doStepMicro(true);
      }, 0);
    }
  }, [doStepMicro]);

  // La velocidad afecta al movimiento del paquete (rAF) vía prop speed, no requiere reiniciar temporizador.

  useEffect(() => {
    return () => {
      runningRef.current = false;
      clearTimer();
    };
  }, [clearTimer]);

  const actions = useMemo<CpuActions>(
    () => ({
      setSource(source: string) {
        dispatch({ type: 'setSource', source });
      },
      setSpeed(speed: number) {
        dispatch({ type: 'setSpeed', speed });
      },
      setBinaryMode(value: boolean) {
        dispatch({ type: 'setBinaryMode', value });
      },
      setAnimations(value: boolean) {
        dispatch({ type: 'setAnimations', value });
      },
      assemble(source?: string) {
        pause();
        const text = source ?? stateRef.current.source;
        const result = assemble(text);
        dispatch({ type: 'setAssembleResult', result });
        if (Array.isArray(result)) {
          dispatch({
            type: 'setErrors',
            errors: result.map((e) => `Línea ${e.line} (${e.code}): ${e.message}`),
          });
          return result;
        }
        cpuRef.current.loadProgram(result.words);
        dispatch({ type: 'setErrors', errors: [] });
        dispatch({
          type: 'sync',
          snapshot: cpuRef.current.snapshot,
          halted: cpuRef.current.halted,
          running: false,
          ramWords: snapshotRam(cpuRef.current),
        });
        return result;
      },
      stepMicro() {
        pause();
        stepMicro();
      },
      stepInstruction() {
        pause();
        const cpu = cpuRef.current;
        if (cpu.halted) {
          dispatch({ type: 'setHalted', halted: true });
          return;
        }
        try {
          const events = cpu.stepInstruction();
          const last = events[events.length - 1];
          if (last) {
            const needsFlow = stateRef.current.animations;
            dispatch({ type: 'applyEvent', event: last, ramWords: snapshotRam(cpu), flowPending: needsFlow });
          }
        } catch (error) {
          dispatch({ type: 'setErrors', errors: [formatFault(error)] });
          dispatch({ type: 'setRunning', running: false });
          dispatch({ type: 'setFlowPending', flowPending: false });
        }
      },
      run,
      pause,
      onFlowEnd,
      reset() {
        pause();
        cpuRef.current.reset();
        dispatch({ type: 'setErrors', errors: [] });
        dispatch({ type: 'setFlowPending', flowPending: false });
        dispatch({
          type: 'sync',
          snapshot: cpuRef.current.snapshot,
          halted: cpuRef.current.halted,
          running: false,
          ramWords: snapshotRam(cpuRef.current),
        });
      },
      clearRam() {
        pause();
        cpuRef.current.memory.clear();
        cpuRef.current.reset();
        dispatch({ type: 'setAssembleResult', result: null });
        dispatch({ type: 'setErrors', errors: [] });
        dispatch({ type: 'setFlowPending', flowPending: false });
        dispatch({
          type: 'sync',
          snapshot: cpuRef.current.snapshot,
          halted: cpuRef.current.halted,
          running: false,
          ramWords: snapshotRam(cpuRef.current),
        });
      },
      loadExample(name: string) {
        pause();
        const source = EXAMPLES[name];
        if (source === undefined) {
          dispatch({ type: 'setErrors', errors: [`Ejemplo no encontrado: ${name}`] });
          return;
        }
        dispatch({ type: 'setSource', source });
        const result = assemble(source);
        dispatch({ type: 'setAssembleResult', result });
        if (Array.isArray(result)) {
          dispatch({
            type: 'setErrors',
            errors: result.map((e) => `Línea ${e.line} (${e.code}): ${e.message}`),
          });
          return;
        }
        cpuRef.current.loadProgram(result.words);
        dispatch({ type: 'setErrors', errors: [] });
        dispatch({ type: 'setFlowPending', flowPending: false });
        dispatch({
          type: 'sync',
          snapshot: cpuRef.current.snapshot,
          halted: cpuRef.current.halted,
          running: false,
          ramWords: snapshotRam(cpuRef.current),
        });
      },
      loadProgramFile(source: string) {
        pause();
        dispatch({ type: 'setSource', source });
        dispatch({ type: 'setErrors', errors: [] });
        dispatch({ type: 'setAssembleResult', result: null });
      },
      setStackInitial(value: number) {
        pause();
        const clamped = Number.isFinite(value) ? Math.max(0, Math.min(254, Math.trunc(value))) : SP_INITIAL;
        const even = clamped % 2 === 0 ? clamped : clamped - 1;
        cpuRef.current = new Cpu({ spInitial: even });
        schedulerRef.current = null;
        dispatch({ type: 'setStackInitial', value: even });
        dispatch({ type: 'setErrors', errors: [] });
        dispatch({ type: 'setFlowPending', flowPending: false });
        dispatch({ type: 'setAssembleResult', result: null });
        dispatch({ type: 'setScheduler', scheduler: { processes: [], readyQueue: [], currentPid: null, quantum: 3, gantt: [] } });
        dispatch({
          type: 'sync',
          snapshot: cpuRef.current.snapshot,
          halted: cpuRef.current.halted,
          running: false,
          ramWords: snapshotRam(cpuRef.current),
        });
      },
      schedulerCreateFromExample(name: string) {
        pause();
        const source = EXAMPLES[name];
        if (!source) return;
        const result = assemble(source);
        if (Array.isArray(result)) return;
        if (!schedulerRef.current) {
          schedulerRef.current = new RoundRobinScheduler({ cpu: cpuRef.current, quantum: stateRef.current.scheduler.quantum || 3 });
        }
        const sched = schedulerRef.current;
        const base = sched.allProcesses.length * 64;
        const limite = Math.min(254, base + 63);
        const pcb = sched.createProcess({ nombre: name, program: result.words, base, limite });
        sched.admit(pcb.pid);
        if (!sched.current) sched.admitAll();
        const prev = stateRef.current.scheduler.gantt;
        dispatch({ type: 'setScheduler', scheduler: { processes: sched.allProcesses, readyQueue: sched.readyList, currentPid: sched.current?.pid ?? null, quantum: sched.quantumValue, gantt: prev } });
        dispatch({ type: 'sync', snapshot: cpuRef.current.snapshot, halted: cpuRef.current.halted, running: false, ramWords: snapshotRam(cpuRef.current) });
      },
      schedulerSetQuantum(q: number) {
        if (!schedulerRef.current) {
          schedulerRef.current = new RoundRobinScheduler({ cpu: cpuRef.current, quantum: q });
        } else {
          schedulerRef.current.setQuantum(q);
        }
        const sched = schedulerRef.current;
        const prev = stateRef.current.scheduler.gantt;
        dispatch({ type: 'setScheduler', scheduler: { processes: sched.allProcesses, readyQueue: sched.readyList, currentPid: sched.current?.pid ?? null, quantum: sched.quantumValue, gantt: prev } });
      },
      schedulerStep() {
        pause();
        const sched = schedulerRef.current;
        if (!sched) return;
        const events = sched.stepInstruction();
        const lastMicro = [...events].reverse().find((e) => (e as any).kind !== 'CONTEXT_SWITCH') as MicroStepEvent | undefined;
        if (lastMicro) {
          const needsFlow = stateRef.current.animations;
          dispatch({ type: 'applyEvent', event: lastMicro, ramWords: snapshotRam(cpuRef.current), flowPending: needsFlow });
        } else {
          dispatch({ type: 'sync', snapshot: cpuRef.current.snapshot, halted: cpuRef.current.halted, running: false, ramWords: snapshotRam(cpuRef.current) });
        }
        const current = sched.current;
        const prev = stateRef.current.scheduler.gantt;
        const gantt = current ? [...prev, { pid: current.pid, nombre: current.nombre, estado: current.estado }].slice(-100) : prev;
        dispatch({ type: 'setScheduler', scheduler: { processes: sched.allProcesses, readyQueue: sched.readyList, currentPid: sched.current?.pid ?? null, quantum: sched.quantumValue, gantt } });
      },
      schedulerTick() {
        const sched = schedulerRef.current;
        if (!sched) return;
        sched.tick();
        const prev = stateRef.current.scheduler.gantt;
        dispatch({ type: 'setScheduler', scheduler: { processes: sched.allProcesses, readyQueue: sched.readyList, currentPid: sched.current?.pid ?? null, quantum: sched.quantumValue, gantt: prev } });
        dispatch({ type: 'sync', snapshot: cpuRef.current.snapshot, halted: cpuRef.current.halted, running: false, ramWords: snapshotRam(cpuRef.current) });
      },
    }),
    [clearTimer, pause, run, stepMicro, onFlowEnd],
  );

  return (
    <CpuDispatchContext.Provider value={dispatch}>
      <CpuActionsContext.Provider value={actions}>
        <CpuStateContext.Provider value={state}>{children}</CpuStateContext.Provider>
      </CpuActionsContext.Provider>
    </CpuDispatchContext.Provider>
  );
}

export function useCPUState(): CpuState {
  const ctx = useContext(CpuStateContext);
  if (!ctx) throw new Error('useCPUState debe usarse dentro de CPUProvider');
  return ctx;
}

export function useCPUActions(): CpuActions {
  const ctx = useContext(CpuActionsContext);
  if (!ctx) throw new Error('useCPUActions debe usarse dentro de CPUProvider');
  return ctx;
}
