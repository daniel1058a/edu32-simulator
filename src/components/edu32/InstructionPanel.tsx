import type { Program } from '../../core/edu32/assembler';
import { WORD_SIZE, decode, instructionFields } from '../../core/edu32/isa';
import { transferKind } from '../../core/edu32/traceSignals';
import { hex, type SimulatorFrame } from './simulatorView';

export default function InstructionPanel({ program, frame }: { program: Program; frame: SimulatorFrame }) {
  const last = frame.last;
  const address = last?.address ?? frame.pc;
  const active = program.instructions[Math.floor(address / WORD_SIZE)];
  const decoded = active ? decode(active.word) : undefined;
  const changes: string[] = [];
  if (last) {
    for (const key of ['pc', 'ir', 'mar', 'mdr'] as const) {
      if (last.before[key] !== last.after[key]) changes.push(`${key.toUpperCase()}: ${hex(last.before[key])} → ${hex(last.after[key])}`);
    }
    last.after.registers.forEach((value, index) => {
      if (last.before.registers[index] !== value) changes.push(`R${index}: ${hex(last.before.registers[index])} → ${hex(value)}`);
    });
  }
  return <section className="trace-panel instruction-panel" aria-label="Codificación y transferencias">
    <div className="trace-heading">
      <span className="micro-badge">{last?.micro ?? '—'}</span>
      <h3>{last ? `${last.phase} · Micropaso actual` : 'Codificación y carga en memoria'}</h3>
      <span className="trace-address">{hex(address, 4)}</span>
    </div>
    <p className="trace-operation">{last ? last.microOps.join(' · ') : 'La suma está ensamblada y cargada en RAM. Avanza por instrucción o micropaso.'}</p>
    {active && decoded ? <details className="instruction-encoding" open>
      <summary>Codificación de la instrucción</summary>
      <div className="instruction-source">
        <span>Original: <code>{active.source.trim()}</code></span>
        <span>Efectiva: <b>{active.mnemonic}</b> · Formato {decoded.format ?? '—'}</span>
        <span>Dirección: <code>{hex(active.address, 4)}</code> · Palabra: <code>{hex(active.word)}</code></span>
      </div>
      <pre className="instruction-binary" aria-label="Palabra binaria de 32 bits">{active.word.toString(2).padStart(32, '0')}</pre>
      <div className="bit-fields" aria-label="Campos de la instrucción activa">
        {instructionFields(decoded).map(({ name, high, low, bits, value }, index) =>
          <div key={name} className={`bit-field field-${index}`} style={{ flexGrow: bits.length }}>
            <span>{high}–{low}</span><b>{name} = {value}</b><code>{bits}</code>
          </div>)}
      </div>
    </details> : <p>No hay una instrucción ensamblada en esta dirección.</p>}
    <ol className="micro-timeline" aria-label="Micropasos de la instrucción activa">
      {frame.current.map(trace => <li key={trace.micro} aria-current={trace === last ? 'step' : undefined}>
        <b>{trace.micro}</b><span>{trace.phase}</span>
      </li>)}
    </ol>
    <div className="instruction-transfers" aria-live="polite">
      <h4>Transferencias activas</h4>
      {last?.transfers.length ? <ul>
        {last.transfers.map(({ path, value }) => <li key={path} className={`bus-${transferKind(path)}`}>
          <b>{path}</b><span>{typeof value === 'number' ? <>
            <code>{hex(value)}</code><code className="transfer-binary">{(value >>> 0).toString(2).padStart(32, '0')}</code>
          </> : value}</span>
        </li>)}
      </ul> : <p>Avanza un micropaso para observar las transferencias del motor.</p>}
    </div>
    {last && <div className="instruction-changes"><h4>Cambios de estado</h4>
      <p>{changes.join(' · ') || 'Sin cambios en el almacenamiento mostrado.'}</p>
    </div>}
  </section>;
}
