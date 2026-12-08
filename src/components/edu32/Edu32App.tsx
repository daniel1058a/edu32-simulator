import { useCallback, useEffect, useRef, useState } from 'react';
import { assemble, type AssemblerError } from '../../core/edu32/assembler';
import { CPU, MICRO_HISTORY_LIMIT, type CpuFaultCode, type CpuPhase } from '../../core/edu32/cpu';
import { WORD_SIZE } from '../../core/edu32/isa';
import suma from '../../examples/edu32-suma.asm?raw';
import InstructionPanel from './InstructionPanel';
import Diagram from './Diagram';
import Explorer, { type Exploration } from './Explorer';
import { useReducedMotion } from './FlowLayer';
import Icon from './Icon';
import MemoryPanel from './MemoryPanel';
import ProgramEditor from './ProgramEditor';
import { advanceFrame, captureFrame, hex } from './simulatorView';
import './edu32.css';

const demo = assemble(suma);
if (!demo.ok) throw new Error('El ejemplo de suma debe ensamblar sin errores.');
const demoProgram = demo.program;

const PHASES: CpuPhase[] = ['FETCH', 'DECODE', 'EXECUTE', 'WRITEBACK'];
const FAULT_MESSAGES: Record<CpuFaultCode, string> = {
  DIV_BY_ZERO: 'División por cero',
  INVALID_OPCODE: 'Código de operación inválido',
  MISALIGNED_ACCESS: 'Dirección sin alinear a cuatro bytes',
  MEM_OUT_OF_RANGE: 'Dirección fuera de la RAM',
  STACK_OVERFLOW: 'Desbordamiento de pila',
  STACK_UNDERFLOW: 'Pila vacía',
  MAX_STEPS_EXCEEDED: 'Límite de instrucciones alcanzado',
};
type Mode = 'paused' | 'run' | 'instruction';

export default function Edu32App() {
  const [cpu] = useState(() => new CPU(demoProgram));
  const [frame, setFrame] = useState(() => captureFrame(cpu));
  const frameHistory = useRef<(typeof frame)[]>([]);
  const [restored, setRestored] = useState(false);
  const [source, setSource] = useState(suma);
  const [loadedSource, setLoadedSource] = useState(suma);
  const [program, setProgram] = useState(demoProgram);
  const [errors, setErrors] = useState<AssemblerError[]>([]);
  const [mode, setMode] = useState<Mode>('paused');
  const [speed, setSpeed] = useState(0.5);
  const [showValues, setShowValues] = useState(true);
  const [completed, setCompleted] = useState<string>();
  const reducedMotion = useReducedMotion();
  const [exploration, setExploration] = useState<Exploration | null>(null);
  const [pauseOnExplore, setPauseOnExplore] = useState(true);
  const inspectionTrigger = useRef<SVGGElement | null>(null);
  const dirty = source !== loadedSource;
  const canAdvance = !dirty && frame.status === 'RUNNING';
  const running = mode !== 'paused';
  const last = frame.last;
  const batch = `${frame.session}-${frame.sequence}`;
  const busy = !reducedMotion && !!last?.transfers.length && completed !== batch;
  const finish = useCallback(() => setCompleted(batch), [batch]);
  const flowSettings = { speed, reducedMotion: reducedMotion || restored, showValues };
  const phase = last?.phase ?? frame.phase;
  const activeLine = last && !dirty ? program.instructions[last.address / WORD_SIZE]?.line : undefined;
  const status = frame.status === 'FAULT' ? 'Fallo'
    : frame.status === 'HALTED' ? 'Finalizado'
    : running ? 'En ejecución'
    : last ? 'En pausa' : 'Listo';

  const tick = useCallback(() => {
    frameHistory.current.push(frame);
    if (frameHistory.current.length > MICRO_HISTORY_LIMIT) frameHistory.current.shift();
    setRestored(false);
    setCompleted(undefined);
    const next = advanceFrame(cpu, frame);
    setFrame(next);
    if (next.status !== 'RUNNING' || (mode === 'instruction' && next.instructions > frame.instructions)) {
      setMode('paused');
    }
  }, [cpu, frame, mode]);

  useEffect(() => {
    if (!running || !canAdvance || busy) return;
    const timer = window.setTimeout(tick, Math.max(30, 120 / speed));
    return () => window.clearTimeout(timer);
  }, [busy, canAdvance, running, speed, tick]);

  useEffect(() => {
    if (exploration === null) inspectionTrigger.current?.focus();
  }, [exploration]);

  function load(text: string) {
    setMode('paused');
    const result = assemble(text);
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    if (result.program.words.length === 0) {
      setErrors([{ line: 1, code: 'SYNTAX_ERROR', message: 'Escribe al menos una instrucción en .text.' }]);
      return;
    }
    cpu.load(result.program);
    frameHistory.current = [];
    setRestored(false);
    setProgram(result.program);
    setLoadedSource(text);
    setErrors([]);
    setFrame(captureFrame(cpu));
  }

  return (
    <div className="edu-shell">
      <header className="edu-header">
        <div className="header-inner">
          <div className="edu-brand">
            <span className="brand-icon"><Icon name="chip" /></span>
            <h1>EDU<span>‑</span>32</h1>
            <span className="brand-label">Simulador de CPU</span>
          </div>
          <div className="header-right">
            <span className="architecture-label">32 bits <span>·</span> 16 registros <span>·</span> 64 KiB</span>
            <span role="status" className={`status-badge ${frame.status.toLowerCase()} ${running ? 'is-running' : ''}`}><span />{status}</span>
          </div>
        </div>
      </header>

      <main className="edu-main">
        <div className="execution-bar" aria-label="Controles de ejecución">
          <div className="execution-buttons">
            <button className="button run-button" type="button" disabled={!running && !canAdvance} onClick={() => setMode(running ? 'paused' : 'run')}>
              <Icon name={running ? 'pause' : 'play'} />{running ? 'Pausar' : 'Ejecutar'}
            </button>
            <button className="button" type="button" disabled={running || !canAdvance} title="Ejecutar hasta el final de la instrucción" onClick={() => setMode('instruction')}>
              <Icon name="step" />Instrucción
            </button>
            <button className="button" type="button" disabled={running || !canAdvance || busy} onClick={tick}>
              <Icon name="micro" />Micropaso
            </button>
            <button className="button" type="button" disabled={!cpu.canStepBack} onClick={() => {
              setMode('paused');
              const previous = frameHistory.current.pop();
              if (previous && cpu.stepBack()) {
                setRestored(true);
                setCompleted(`${previous.session}-${previous.sequence}`);
                setFrame(previous);
              }
            }}>Anterior</button>
            <button className="button reset-button" type="button" onClick={() => {
              setMode('paused');
              cpu.reset();
              frameHistory.current = [];
              setRestored(false);
              setFrame(captureFrame(cpu));
            }}>
              <Icon name="reset" />Reiniciar
            </button>
          </div>
          <div className="flow-settings">
            <label className="speed-control">
              Velocidad de animación
              <select value={speed} onChange={(event) => setSpeed(Number(event.currentTarget.value))}>
                {[0.125, 0.25, 0.5, 1].map(value => <option key={value} value={value}>{value}×</option>)}
              </select>
            </label>
            <label className="explore-setting">
              <input type="checkbox" checked={showValues} onChange={(event) => setShowValues(event.currentTarget.checked)} />
              Mostrar valores en las conexiones
            </label>
          </div>
          <label className="explore-setting">
            <input type="checkbox" checked={pauseOnExplore} onChange={(event) => {
              const pause = event.currentTarget.checked;
              setPauseOnExplore(pause);
              if (pause && exploration) setMode('paused');
            }} />
            Pausar al explorar
          </label>
        </div>

        {frame.fault && (
          <p className="fault-banner" role="alert">
            <strong>{FAULT_MESSAGES[frame.fault.code]}</strong> · PC {hex(frame.fault.pc, 4)} · <code>{frame.fault.code}</code>
          </p>
        )}

        {exploration && <Explorer location={exploration} frame={frame} onNavigate={setExploration} />}

        <div className="edu-workspace" hidden={exploration !== null}>
          <section className="work-panel diagram-panel" aria-labelledby="diagram-title">
            <header className="panel-heading diagram-heading">
              <h2 id="diagram-title">Ruta de datos</h2>
              <div className="bus-legend" aria-label="Tipos de conexiones">
                <span className="bus-data">Datos</span>
                <span className="bus-address">Direcciones</span>
                <span className="bus-control">Control</span>
              </div>
            </header>
            <div className="phase-bar">
              <ol className="phase-track" aria-label="Fases de ejecución">
                {PHASES.map((item) => (
                  <li key={item} aria-current={phase === item ? 'step' : undefined}>{item}</li>
                ))}
              </ol>
              <span className="instruction-counter"><b>{frame.instructions}</b> {frame.instructions === 1 ? 'instrucción' : 'instrucciones'}</span>
            </div>

            <Diagram frame={frame} settings={flowSettings} serial={batch} onComplete={finish} onInspect={(target, trigger) => {
              if (pauseOnExplore) setMode('paused');
              inspectionTrigger.current = trigger;
              setExploration({ component: target });
            }} />

            <InstructionPanel program={program} frame={frame} />
          </section>

          <aside className="edu-sidebar" aria-label="Programa y memoria">
            <ProgramEditor
              source={source}
              activeLine={activeLine}
              dirty={dirty}
              errors={errors}
              onChange={(text) => {
                setMode('paused');
                setSource(text);
                setErrors([]);
              }}
              onAssemble={() => load(source)}
              onExample={(text) => {
                setSource(text);
                load(text);
              }}
            />
            <MemoryPanel current={frame.mar} program={program} readWord={(address) => cpu.readWord(address)} />
          </aside>
        </div>
      </main>

    </div>
  );
}
