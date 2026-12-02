import { useCallback, useEffect, useRef, useState } from 'react';
import { assemble, type AssemblerError } from '../../core/edu32/assembler';
import { CPU, type CpuFaultCode, type CpuPhase } from '../../core/edu32/cpu';
import { WORD_SIZE } from '../../core/edu32/isa';
import factorial from '../../examples/edu32-factorial.asm?raw';
import Diagram from './Diagram';
import Explorer, { type Exploration } from './Explorer';
import { useReducedMotion } from './FlowLayer';
import Icon from './Icon';
import MemoryPanel from './MemoryPanel';
import ProgramEditor from './ProgramEditor';
import { advanceFrame, captureFrame, hex } from './simulatorView';
import './edu32.css';

const demo = assemble(factorial);
if (!demo.ok) throw new Error('El ejemplo del factorial debe ensamblar sin errores.');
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
  const [source, setSource] = useState(factorial);
  const [loadedSource, setLoadedSource] = useState(factorial);
  const [program, setProgram] = useState(demoProgram);
  const [errors, setErrors] = useState<AssemblerError[]>([]);
  const [mode, setMode] = useState<Mode>('paused');
  const [speed, setSpeed] = useState(2);
  const [showValues, setShowValues] = useState(false);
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
  const flowSettings = { speed, reducedMotion, showValues };
  const phase = last?.phase ?? frame.phase;
  const activeLine = last && !dirty ? program.instructions[last.address / WORD_SIZE]?.line : undefined;
  const status = frame.status === 'FAULT' ? 'Fallo'
    : frame.status === 'HALTED' ? 'Finalizado'
    : running ? 'En ejecución'
    : last ? 'En pausa' : 'Listo';

  const tick = useCallback(() => {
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
            <button className="button reset-button" type="button" onClick={() => {
              setMode('paused');
              cpu.reset();
              setFrame(captureFrame(cpu));
            }}>
              <Icon name="reset" />Reiniciar
            </button>
          </div>
          <div className="flow-settings">
            <label className="speed-control">
              Velocidad de animación
              <input type="range" min={0.5} max={8} step={0.5} value={speed}
                aria-valuetext={`${speed.toLocaleString('es')}×`}
                onChange={(event) => setSpeed(event.currentTarget.valueAsNumber)} />
              <output>{speed.toLocaleString('es')}×</output>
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

        {exploration && <Explorer location={exploration} frame={frame} onNavigate={setExploration} flowSettings={flowSettings} />}

        <div className="edu-workspace" hidden={exploration !== null}>
          <section className="work-panel diagram-panel" aria-labelledby="diagram-title">
            <header className="panel-heading diagram-heading">
              <h2 id="diagram-title">Ruta de datos</h2>
              <div className="bus-legend" aria-label="Tipos de conexiones">
                <span className="bus-data">Datos</span>
                <span className="bus-address">Direcciones</span>
                <span className="bus-control">Control</span>
                <span className="bus-clock" title="Disponible donde se modela el reloj, como en el laboratorio">Reloj</span>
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

            <div className="trace-panel">
              <div className="trace-heading">
                <span className="micro-badge">{last?.micro ?? '—'}</span>
                <h3>{last ? 'Micropaso actual' : 'Programa preparado'}</h3>
                {last && <span className="trace-address">{hex(last.address, 4)}</span>}
              </div>
              <p className="trace-operation">
                {last ? last.microOps.join(' · ') : 'Ejecuta el factorial o avanza un micropaso para ver la primera transferencia.'}
              </p>
            </div>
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
              onExample={() => {
                setSource(factorial);
                load(factorial);
              }}
            />
            <MemoryPanel current={frame.mar} program={program} readWord={(address) => cpu.readWord(address)} />
          </aside>
        </div>
      </main>

    </div>
  );
}
