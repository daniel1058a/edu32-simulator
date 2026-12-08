import { FLAG_ORDER, decode, instructionFields } from '../../core/edu32/isa';
import type { TransferPath } from '../../core/edu32/cpu';
import type { NodeId } from './Diagram';
import { hex, instructionDetails, type SimulatorFrame } from './simulatorView';

const SIGNALS: Record<string, [string, string, TransferPath[]]> = {
  ALUOp: ['ALU', 'Seleccionar operación', ['control-alu']],
  ALUSrc: ['Entrada B de ALU', 'Seleccionar registro o inmediato', ['control-mux']],
  RegWrite: ['Banco de registros', 'Confirmar escritura en registro', ['writeback-registers']],
  FlagsWrite: ['Banderas', 'Almacenar banderas calculadas', ['result-flags']],
  MemRead: ['RAM', 'Leer palabra de datos', ['ram-mdr']],
  MemWrite: ['RAM', 'Escribir palabra', ['mdr-ram']],
  MemToReg: ['Banco de registros', 'Seleccionar dato leído de memoria', ['mdr-writeback']],
  Branch: ['PC / control', 'Evaluar salto condicional', ['flags-control','decoder-branch','branch-pc']],
  Jump: ['PC', 'Seleccionar salto o retorno', ['decoder-branch','branch-pc','mdr-pc']],
};

export default function FocusedInspector({ target, frame }: { target: NodeId; frame: SimulatorFrame }) {
  const { decoded, alu, regReads, regWrites, control } = instructionDetails(frame);
  const last = frame.last;
  const has = (...paths: TransferPath[]) => last?.transfers.some(t => paths.includes(t.path)) ?? false;
  const flags = (v: typeof frame.flags) => FLAG_ORDER.map(f => `${f}=${Number(v[f])}`).join('  ');
  if (target === 'registers') return <>
    <p>R0–R15 · dos puertos de lectura y entrada de escritura. R0 conserva cero.</p>
    <dl className="inspect-values">
      <div><dt>Selección</dt><dd>{decoded ? `rd=${decoded.rd ?? '—'} · rs1=${decoded.rs1 ?? '—'} · rs2=${decoded.rs2 ?? '—'}` : '—'}</dd></div>
      <div><dt>Lecturas</dt><dd>{regReads?.map(r => `${r.port} ← ${r.reg} (${r.value|0} · ${hex(r.value)})`).join(' · ') || '—'}</dd></div>
      <div><dt>Escrituras</dt><dd>{regWrites?.map(r => `${r.reg}: ${r.old|0} → ${r.new|0} (${hex(r.old)} → ${hex(r.new)})`).join(' · ') || '—'}</dd></div>
    </dl>
    <table className="inspect-registers"><thead><tr><th>Registro</th><th>Hexadecimal</th><th>Decimal con signo</th></tr></thead><tbody>
      {frame.registers.map((v,i) => { const reg = `R${i}`, write = regWrites?.find(r => r.reg === reg), read = regReads?.some(r => r.reg === reg); return <tr key={reg} className={write ? 'register-written' : read ? 'register-read' : ''}><th>{reg} {write ? '· Escritura' : read ? '· Lectura' : ''}</th><td>{write ? `${hex(write.old)} → ${hex(v)}` : hex(v)}</td><td>{write ? `${write.old|0} → ${v|0}` : v|0}</td></tr>; })}
    </tbody></table>
  </>;
  if (target === 'alu') {
    const a = alu?.a ?? regReads?.find(r => r.port === 'A')?.value;
    const bTransfer = frame.current.flatMap(t => t.transfers).filter(t => t.path === 'mux-alu').at(-1)?.value;
    const b = alu?.b ?? (typeof bTransfer === 'number' ? bTransfer : undefined);
    const number = (v: number | undefined) => v === undefined ? '—' : `${v|0} · ${hex(v)}`;
    const rows = [
      ['Operación seleccionada', alu?.op ?? control?.ALUOp ?? '—', 'operation', has('control-alu')],
      ['Operando A', number(a), 'operand', has('register-a') || !!last?.alu],
      ['Operando B', number(b), 'operand', has('mux-alu') || !!last?.alu],
      ['Resultado calculado', number(alu?.result), 'result', !!last?.alu],
      ['Banderas almacenadas', flags(frame.flags), 'stored', has('result-flags')],
      ['Banderas de salida calculadas', alu ? flags(alu.flags) : '—', 'result', !!last?.alu],
    ] as const;
    return <div className="alu-text"><dl>{rows.map(([label,value,kind,on]) => <div key={label} className={`alu-line alu-${kind}`}><dt>{label}</dt><dd key={`${last?.micro}-${last?.address}-${value}`} className={on ? 'value-arrived' : ''}>{value}</dd></div>)}</dl><p>Los valores calculados se conservan como referencia durante la instrucción; las banderas almacenadas cambian al confirmarse la escritura.</p></div>;
  }
  const stored = decode(frame.ir), fields = instructionFields(stored);
  const interpretation = (name: string, value: number) => {
    if (name === 'opcode') return stored.mnemonic ?? 'Opcode no válido';
    if (name === 'imm18') return `${stored.imm} · extensión ${stored.spec?.immediate === 'unsigned' ? 'con ceros' : 'de signo'} a 32 bits: ${hex(stored.imm)}`;
    if (name === 'offset26') return stored.spec?.operands.some(o => o.kind === 'label') ? `${stored.offset} palabras con signo · desplazamiento ${stored.offset * 4} bytes desde PC siguiente` : 'No utilizado por esta instrucción';
    if (name === 'reservado') return 'Reservado';
    const used = stored.spec?.operands.some(o => o.kind === name || (name === 'rs1' && o.kind === 'mem'));
    return used ? `R${value}` : 'No utilizado';
  };
  const destination = (name: string) => name === 'opcode' ? 'Unidad de control / selección de operación' : name === 'rs1' ? 'Puerto A del banco de registros (D2)' : name === 'rs2' ? 'Puerto B del banco de registros (D2)' : name === 'rd' ? ['SW','PUSH'].includes(stored.mnemonic ?? '') ? 'Lectura D del banco de registros (D2)' : 'Selección del registro destino' : name === 'imm18' ? 'Selección B / inmediato (D2)' : name === 'offset26' ? 'Cálculo del destino de salto' : '—';
  return <div className="control-inspector">
    <section><h3>A. Instrucción recibida</h3><p>IR: <code>{hex(frame.ir)}</code></p>
      <div className="bit-fields" aria-label="Campos de los 32 bits">{fields.map((f,i) => <div key={f.name} className={`bit-field field-${i}`} style={{flexGrow:f.bits.length}}><span>{f.high}–{f.low}</span><b>{f.name}</b><code>{f.bits}</code></div>)}</div>
    </section>
    <section><h3>B. Decodificación</h3>{decoded ? <><p><strong>{decoded.mnemonic}</strong> · Formato {decoded.fmt}</p><table><thead><tr><th>Campo</th><th>Valor binario</th><th>Interpretación</th><th>Destino funcional</th></tr></thead><tbody>{fields.map(f => <tr key={f.name}><th>{f.name}</th><td><code>{f.bits}</code></td><td>{interpretation(f.name,f.value)}</td><td>{interpretation(f.name,f.value).startsWith('No utilizado') ? '—' : destination(f.name)}</td></tr>)}</tbody></table></> : <p>Pendiente de D1. Los campos recibidos se muestran arriba.</p>}</section>
    <section><h3>C. Señales de control</h3><p>Configuración decodificada; el resaltado indica uso observado en el micropaso actual.</p>{control ? <table><thead><tr><th>Señal</th><th>Valor</th><th>Destinatario</th><th>Propósito</th><th>Uso actual</th></tr></thead><tbody>{Object.entries(control).map(([name,value]) => { const [recipient,purpose,paths] = SIGNALS[name] ?? ['—','—',[]]; const used = has(...paths) && (name !== 'MemRead' || !!last?.memAccess) && (value !== false); return <tr key={name} className={used ? 'signal-used' : value !== false && value !== 'NONE' ? 'signal-configured' : ''}><th>{name}</th><td>{typeof value === 'boolean' ? Number(value) : value}</td><td>{recipient}</td><td>{purpose}</td><td>{used ? 'Observado' : '—'}</td></tr>; })}</tbody></table> : <p>Pendiente de D1.</p>}</section>
  </div>;
}
