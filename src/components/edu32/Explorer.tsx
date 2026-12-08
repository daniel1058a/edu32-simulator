import { useEffect, useRef } from 'react';
import { NODES, type NodeId } from './Diagram';
import Inspector from './Inspector';
import { type SimulatorFrame } from './simulatorView';

export interface Exploration { readonly component: NodeId; }

export default function Explorer({ location, frame, onNavigate }: {
  location: Exploration;
  frame: SimulatorFrame;
  onNavigate: (location: Exploration | null) => void;
}) {
  const { component } = location;
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, [component]);
  return (
    <section className="work-panel explorer-panel" aria-labelledby="explorer-title" onKeyDown={(event) => {
      if (event.key === 'Escape') { event.preventDefault(); onNavigate(null); }
    }}>
      <header className="panel-heading"><h2 ref={heading} tabIndex={-1} id="explorer-title">{NODES[component]}</h2></header>
      <nav className="explorer-navigation" aria-label="Ruta de exploración">
        <ol>
          <li><button className="button small-button" type="button" onClick={() => onNavigate(null)}>Datapath</button></li>
          <li><span aria-current="page">{NODES[component]}</span></li>
        </ol>
        <button className="button small-button" type="button" onClick={() => onNavigate(null)}>Volver al datapath</button>
      </nav>
      <div className="explorer-body inspect-body">
        <Inspector target={component} frame={frame} />
      </div>
    </section>
  );
}
