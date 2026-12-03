import { useEffect, useRef } from 'react';
import type { SignalKind, SignalValue } from '../../core/edu32/traceSignals';
import { NODES, routeTouches, type NodeId } from './Diagram';
import Inspector from './Inspector';
import CircuitExplorer, { circuits, type CircuitId } from './CircuitExplorer';
import AluExplorer from './AluExplorer';
import type { FlowSettings } from './FlowLayer';
import { hex, type SimulatorFrame } from './simulatorView';

export interface Exploration {
  readonly component: NodeId;
  readonly circuit?: CircuitId | 'aluWord';
  readonly gate?: string;
}

const availableCircuits: Partial<Record<NodeId, CircuitId>> = {
  alu: 'adder',
  registers: 'flipFlop',
  pc: 'flipFlop',
  sp: 'flipFlop',
  ir: 'flipFlop',
  mar: 'flipFlop',
  mdr: 'flipFlop',
};

const signalNames: Record<SignalKind, string> = {
  data: 'Datos', address: 'Direcciones', control: 'Control', clock: 'Reloj',
};

function displaySignal(reading: SignalValue) {
  if (reading.type === 'unavailable') return `No disponible. ${reading.reason}`;
  if (reading.type === 'label') return reading.value;
  return `${reading.value.toString(2).padStart(reading.width, '0')} · ${reading.width} bit(s)`;
}

function ObservedSignals({ component, frame }: { component: NodeId; frame: SimulatorFrame }) {
  const last = frame.last;
  const signals = last?.signals.filter(({ path, id, kind }) => (
    path ? routeTouches(path, component)
      : kind === 'clock' || (component === 'alu' && id.startsWith('ALU.'))
        || (component === 'control' && kind === 'control')
  ));
  return (
    <details className="trace-detail">
      <summary>Captura del micropaso y señales</summary>
      {last ? (
        <>
          <p>Sesión {frame.session} · micropaso {frame.sequence} ({last.micro}) · {last.phase} → {frame.phase}</p>
          <p>PC {hex(last.before.pc, 4)} → {hex(last.after.pc, 4)} · instrucción en {hex(last.address, 4)}</p>
          <ul className="signal-readout">
            {signals?.map(({ id, kind, direction, reading }) => (
              <li key={id}><strong>{id}</strong> · {signalNames[kind]} · {
                direction === 'input' ? 'entrada' : direction === 'output' ? 'salida' : 'transferencia'
              } · <code>{displaySignal(reading)}</code></li>
            ))}
          </ul>
        </>
      ) : <p>Avanza un micropaso para ver una captura del motor.</p>}
    </details>
  );
}

export default function Explorer({ location, frame, onNavigate, flowSettings }: {
  location: Exploration;
  frame: SimulatorFrame;
  onNavigate: (location: Exploration | null) => void;
  flowSettings: FlowSettings;
}) {
  const { component, circuit, gate } = location;
  const heading = useRef<HTMLHeadingElement>(null);
  const available = availableCircuits[component];
  const circuitTitle = circuit === 'aluWord' ? 'ALU digital de 32 bits' : circuit ? circuits[circuit].title : undefined;
  const title = gate ?? circuitTitle ?? NODES[component];
  const parent = gate ? { component, circuit } : circuit ? { component } : null;

  useEffect(() => {
    heading.current?.focus();
  }, [component, circuit, gate]);

  return (
    <section className="work-panel explorer-panel" aria-labelledby="explorer-title" onKeyDown={(event) => {
      if (event.key === 'Escape' && event.target instanceof Element && !event.target.closest('select')) {
        event.preventDefault();
        onNavigate(parent);
      }
    }}>
      <header className="panel-heading"><h2 ref={heading} tabIndex={-1} id="explorer-title">{title}</h2></header>
      <nav className="explorer-navigation" aria-label="Ruta de exploración">
        <ol>
          <li><button className="button small-button" type="button" onClick={() => onNavigate(null)}>Datapath</button></li>
          <li>{circuit
            ? <button className="button small-button" type="button" onClick={() => onNavigate({ component })}>{NODES[component]}</button>
            : <span aria-current="page">{NODES[component]}</span>}</li>
          {circuit && <li>{gate
            ? <button className="button small-button" type="button" onClick={() => onNavigate({ component, circuit })}>{circuitTitle}</button>
            : <span aria-current="page">{circuitTitle}</span>}</li>}
          {gate && <li><span aria-current="page">{gate}</span></li>}
        </ol>
        <button className="button small-button" type="button" onClick={() => onNavigate(parent)}>Volver al nivel anterior</button>
      </nav>

      <div className="explorer-body inspect-body">
        {circuit === 'aluWord' ? <AluExplorer frame={frame} gate={gate} flowSettings={flowSettings}
          onInspect={(id) => onNavigate({ component, circuit, gate: id })} />
          : circuit ? <CircuitExplorer key={circuit} circuitId={circuit} gate={gate} frame={frame} flowSettings={flowSettings} onInspect={({ id }) =>
          onNavigate({ component, circuit, gate: id })} /> : (
          <>
            <Inspector target={component} frame={frame} />
            <div className="circuit-tools">
              {(component === 'alu' || component === 'flags') && <button type="button" className="button"
                onClick={() => onNavigate({ component, circuit: 'aluWord' })}>ALU digital de 32 bits</button>}
              {available && <button type="button" className="button" onClick={() =>
                onNavigate({ component, circuit: available })}>{circuits[available].title}</button>}
            </div>
            <ObservedSignals component={component} frame={frame} />
          </>
        )}
      </div>
    </section>
  );
}
