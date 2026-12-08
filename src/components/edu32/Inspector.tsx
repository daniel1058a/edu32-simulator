import { FLAG_ORDER, decode, instructionFields } from '../../core/edu32/isa';
import { routeTouches, type NodeId } from './Diagram';
import { hex, instructionDetails, type SimulatorFrame } from './simulatorView';
import FocusedInspector from './FocusedInspector';

export default function Inspector({ target, frame }: { target: NodeId; frame: SimulatorFrame }) {
  const focused = ['registers', 'alu', 'control'].includes(target);
  if (focused) return <FocusedInspector target={target} frame={frame} />;
  const { decoded, alu, regReads, regWrites, control } = instructionDetails(frame);
  const active = frame.last?.transfers.some(t => routeTouches(t.path, target));
  const flags = (v: typeof frame.flags) => FLAG_ORDER.map(f => `${f}=${Number(v[f])}`).join(' ');
  let labels: string[] = [], values: string[] = [], note = '';
  let branch = false;
  switch (target) {
    case 'alu':
      branch = true;
      labels = ['Entrada A', 'Entrada B', 'Operación ALU', 'Resultado', 'Banderas de salida'];
      values = [alu ? hex(alu.a) : '—', alu ? hex(alu.b) : '—', alu?.op ?? '—', alu ? hex(alu.result) : '—', alu ? flags(alu.flags) : '—'];
      note = `Banderas almacenadas: ${flags(frame.flags)}. Operandos y resultado disponibles cuando el motor los calcula.`;
      break;
    case 'registers':
      branch = true;
      labels = ['Selección rs1 / rs2', 'Entrada de escritura D', 'Banco R0–R15', 'Salida A', 'Salida B'];
      values = [decoded ? `${decoded.rs1 ?? '—'} / ${decoded.rs2 ?? '—'}` : '—', regWrites?.map(r => `${r.reg} ← ${hex(r.new)}`).join(' · ') || 'Sin escritura', '16 × 32 bits', ...['A','B'].map(p => regReads?.filter(r => r.port === p).map(r => `${r.reg}: ${hex(r.value)}`).join('') || '—')];
      note = 'Dos puertos leen operandos; D escribe en el registro seleccionado. R0 siempre conserva cero.';
      break;
    case 'ram': {
      const access = frame.last?.memAccess;
      labels = ['MAR · dirección', `RAM [${hex(access?.addr ?? frame.mar, 4)}]`, 'MDR · dato'];
      values = [hex(frame.mar, 4), access ? hex(access.value) : 'Sin acceso', hex(frame.mdr)];
      note = `${access ? access.kind === 'R' ? 'Lectura: RAM → MDR.' : 'Escritura: MDR → RAM.' : 'Sin acceso en este micropaso.'} 64 KiB · little-endian.`;
      break;
    }
    case 'control':
      labels = ['Entrada IR', 'Decodificación de opcode', 'Señales hacia componentes'];
      values = [hex(frame.ir), `${(frame.ir >>> 26).toString(2).padStart(6,'0')} · ${decoded?.mnemonic ?? '—'}`, frame.last?.phase ?? 'En espera'];
      note = 'Las señales de la instrucción y las transferencias activas provienen del motor.';
      break;
    case 'pc': {
      const before = frame.last?.before.pc ?? frame.pc;
      labels = ['Dirección anterior', 'Incremento +4', 'PC actual'];
      values = [hex(before,4), hex(before + 4,4), hex(frame.pc,4)];
      note = `F4 confirma +4. W1 confirma saltos y retornos. Actualización real: ${hex(before,4)} → ${hex(frame.pc,4)}.`;
      break;
    }
    case 'ir':
      labels = ['Recepción desde MDR', 'IR · 32 bits almacenados', 'Salida a control'];
      values = [hex(frame.mdr), hex(frame.ir), decode(frame.ir).mnemonic ?? '—'];
      note = 'F3 recibe y almacena los 32 bits. IR conserva la palabra durante la ejecución.';
  }
  const positions = branch ? [[20,20],[20,140],[280,80],[540,20],[540,140]] : [[20,80],[280,80],[540,80]];
  const wires = branch ? ['M220 55 H250 V115 H280','M220 175 H250 V115 H280','M480 115 H510 V55 H540','M480 115 H510 V175 H540'] : ['M220 115 H280', target === 'ram' && frame.last?.memAccess?.kind === 'W' ? 'M540 115 H480' : 'M480 115 H540'];
  return <>
    <div className="functional-board"><svg viewBox="0 0 760 230" role="img" aria-label={`Diagrama funcional de ${target}`}>
      <defs><marker id="functional-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0 L10 5 L0 10 Z" fill="currentColor" /></marker></defs>
      {wires.map((d,i) => <path key={i} d={d} className={`functional-wire ${active ? 'is-active' : ''}`} markerEnd="url(#functional-arrow)" />)}
      {labels.map((label,i) => { const [x,y] = positions[i]; return <g key={label} className={`functional-block ${active ? 'is-active' : ''}`}>
        <rect x={x} y={y} width="200" height="70" /><text x={x+100} y={y+24} textAnchor="middle">{label}</text>
        <foreignObject x={x+6} y={y+32} width="188" height="36"><div className="functional-value">{values[i]}</div></foreignObject>
      </g>; })}
    </svg></div><p>{note}</p>
    {target === 'registers' && <div className="register-map" aria-label="Registros R0 a R15">{frame.registers.map((v,i) => <div key={i} className={regWrites?.some(r => r.reg === `R${i}`) ? 'register-written' : regReads?.some(r => r.reg === `R${i}`) ? 'register-read' : ''}><b>R{i}</b><code>{hex(v)}</code><span>{v|0}</span></div>)}</div>}
    {target === 'control' && <div className="control-signals">{control ? Object.entries(control).filter(([k,v]) => k === 'ALUOp' || v === true).map(([k,v]) => <span key={k}>{k}: {v === true ? 'Activa' : String(v)}</span>) : 'En espera de DECODE.'}</div>}
    {target === 'ir' && <div className="bit-fields" aria-label="Campos de los 32 bits">{instructionFields(decode(frame.ir)).map((f,i) => <div key={f.name} className={`bit-field field-${i}`} style={{flexGrow:f.bits.length}}><span>{f.high}–{f.low}</span><b>{f.name}</b><code>{f.bits}</code></div>)}</div>}
  </>;
}
