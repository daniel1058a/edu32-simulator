import { useEffect, useRef, type ReactNode } from 'react';
import { FLAG_ORDER } from '../../core/edu32/isa';
import { NODES, type NodeId } from './Diagram';
import { hex, instructionDetails, type SimulatorFrame } from './simulatorView';

const DESCRIPTIONS: Partial<Record<NodeId, string>> = {
  pc: 'El PC contiene la dirección de la próxima instrucción. En FETCH avanza cuatro bytes. Un salto tomado lo actualiza durante WRITEBACK.',
  mar: 'MAR mantiene la dirección de la palabra que se va a leer o escribir en RAM.',
  mdr: 'MDR mantiene la palabra transferida entre la memoria y la CPU.',
  ir: 'IR conserva la palabra de 32 bits de la instrucción que se está ejecutando.',
  sp: 'SP apunta a la cima de la pila. La pila crece hacia direcciones menores en palabras de cuatro bytes.',
  ram: 'Los 64 KiB de RAM contienen código, datos y pila. Las palabras de 32 bits se almacenan en orden little-endian.',
  addressMux: 'Selecciona la dirección que recibe MAR. Las entradas provienen del PC, la ALU o SP.',
  operandMux: 'Selecciona la segunda entrada de la ALU entre el dato del banco de registros y el inmediato.',
  writeback: 'Selecciona el resultado de la ALU o el valor de MDR para escribir en el registro destino.',
  nextPc: 'Calcula PC + 4 en FETCH y PC siguiente + desplazamiento × 4 para un salto relativo.',
  pcMux: 'Selecciona el PC secuencial, el destino de un salto o la dirección de retorno que entrega MDR.',
};

function Values({ rows }: { rows: ReadonlyArray<readonly [string, string | number]> }) {
  return (
    <dl className="inspect-values">
      {rows.map(([label, value]) => (
        <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
      ))}
    </dl>
  );
}

function InspectorContent({ target, frame }: { target: NodeId; frame: SimulatorFrame }) {
  const { decoded, alu, regReads, regWrites, control } = instructionDetails(frame);
  switch (target) {
    case 'decoder':
      if (!decoded) return <p>Avanza hasta DECODE para ver los campos del IR.</p>;
      return (
        <>
          <p><strong>{decoded.mnemonic}</strong> · Formato {decoded.fmt} · <code>{hex(frame.ir)}</code></p>
          <div className="bit-fields" aria-label="Campos de la palabra de 32 bits">
            {decoded.fields.map(({ name, high, low, bits }, index) => (
              <div key={name} style={{ flexGrow: bits.length }} className={`bit-field field-${index}`}>
                <span>{high}–{low}</span>
                <b>{name}</b>
                <code>{bits}</code>
              </div>
            ))}
          </div>
          <Values rows={decoded.fields.map(({ name, value }) => [name, value])} />
        </>
      );
    case 'alu':
      if (!alu) return <p>Los operandos y el resultado aparecen al ejecutar una instrucción que utiliza la ALU.</p>;
      return (
        <>
          <p>Operación seleccionada <strong className="operation-tag">{alu.op}</strong></p>
          <Values rows={[
            ['Operando A', `${alu.a | 0} · ${hex(alu.a)}`],
            ['Operando B', `${alu.b | 0} · ${hex(alu.b)}`],
            ['Resultado', `${alu.result | 0} · ${hex(alu.result)}`],
            ['Banderas de salida', FLAG_ORDER.map((flag) => `${flag}=${Number(alu.flags[flag])}`).join('  ')],
          ]} />
        </>
      );
    case 'registers':
      return (
        <>
          <Values rows={[
            ['Lecturas', regReads?.map(({ port, reg, value }) => `${port} ← ${reg} (${value | 0})`).join(' · ') || '—'],
            ['Escrituras', regWrites?.map(({ reg, old, new: value }) => `${reg}: ${old | 0} → ${value | 0}`).join(' · ') || '—'],
          ]} />
          <table className="inspect-registers">
            <thead><tr><th>Registro</th><th>Hexadecimal</th><th>Decimal con signo</th></tr></thead>
            <tbody>
              {frame.registers.map((value, index) => {
                const reg = `R${index}`;
                const written = regWrites?.some((entry) => entry.reg === reg);
                const read = regReads?.some((entry) => entry.reg === reg);
                return (
                  <tr key={reg} className={written ? 'register-written' : read ? 'register-read' : undefined}>
                    <th scope="row">{reg} {written ? '· Escritura' : read ? '· Lectura' : ''}</th>
                    <td>{hex(value)}</td><td>{value | 0}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </>
      );
    case 'control':
      return control
        ? <Values rows={Object.entries(control).map(([name, value]) => [name, typeof value === 'boolean' ? Number(value) : value])} />
        : <p>Las señales de la instrucción aparecen en DECODE.</p>;
    case 'flags':
      return <Values rows={FLAG_ORDER.map((flag) => [flag, Number(frame.flags[flag])])} />;
    default: {
      let values: ReactNode;
      if (target === 'pc' || target === 'mar' || target === 'mdr' || target === 'ir' || target === 'sp') {
        values = <Values rows={[[target.toUpperCase(), hex(frame[target])]]} />;
      }
      if (target === 'ram' && frame.last?.memAccess) {
        const { kind, addr, value } = frame.last.memAccess;
        values = <Values rows={[
          ['Acceso del micropaso', kind === 'R' ? 'Lectura' : 'Escritura'],
          ['Dirección', hex(addr, 4)], ['Palabra', hex(value)],
        ]} />;
      }
      return <><p>{DESCRIPTIONS[target]}</p>{values}</>;
    }
  }
}

export default function Inspector({
  target, frame, onClose,
}: {
  target: NodeId;
  frame: SimulatorFrame;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  return (
    <dialog
      className="edu-dialog"
      ref={dialog}
      aria-labelledby="inspect-title"
      onClose={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) event.currentTarget.close();
      }}
    >
      <article>
        <header className="inspect-header">
          <h2 id="inspect-title">{NODES[target]}</h2>
          <button type="button" className="button icon-button" aria-label="Cerrar inspector" onClick={() => dialog.current?.close()}>×</button>
        </header>
        <div className="inspect-body"><InspectorContent target={target} frame={frame} /></div>
      </article>
    </dialog>
  );
}
