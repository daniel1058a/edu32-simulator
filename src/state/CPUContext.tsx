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
import { Cpu, NO_ALU, type MicroStepEvent } from '../core/cpu';
import { CpuFault } from '../core/fault';
import type { DatapathState } from '../types/datapath';

import bucleContador from '../examples/bucle-contador.asm?raw';
import factorial5 from '../examples/factorial-5.asm?raw';
import sumaArreglo from '../examples/suma-arreglo.asm?raw';
import sumaSimple from '../examples/suma-simple.asm?raw';
import aluDesbordamiento from '../examples/alu-desbordamiento.asm?raw';
import aluAcarreo from '../examples/alu-acarreo.asm?raw';
import aluDesplazamientos from '../examples/alu-desplazamientos.asm?raw';
import aluRotaciones from '../examples/alu-rotaciones.asm?raw';

export const EXAMPLES: Readonly<Record<string, string>> = {
  'suma-simple': sumaSimple,
  'bucle-contador': bucleContador,
  'factorial-5': factorial5,
  'suma-arreglo': sumaArreglo,
  'alu-desbordamiento': aluDesbordamiento,
  'alu-acarreo': aluAcarreo,
  'alu-desplazamientos': aluDesplazamientos,
  'alu-rotaciones': aluRotaciones,
};

/** Intervalo base del temporizador de ejecución (ms). */
export const RUN_BASE_INTERVAL_MS = 1000;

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
  onFlowEnd: () => void;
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
  | { type: 'setFlowPending'; flowPending: boolean };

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
    default:
      return state;
  }
}

export function CPUProvider({ children }: { children: ReactNode }) {
  const cpuRef = useRef(new Cpu());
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
            errors: result.map(
              (e) => `Línea ${e.line} (${e.code}): ${e.message}`,
            ),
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
        // Ejecuta todos los micropasos de la instrucción; anima solo el último para evitar acumulación.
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
