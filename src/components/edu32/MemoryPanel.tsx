import { useState } from 'react';
import type { Program } from '../../core/edu32/assembler';
import { CODE_START, DATA_START, MEM_SIZE, STACK_BASE, WORD_SIZE } from '../../core/edu32/isa';
import Icon from './Icon';
import { hex } from './simulatorView';

const PAGE_SIZE = 8 * WORD_SIZE;
const PAGE_LAST = MEM_SIZE - PAGE_SIZE;
const pageOf = (address: number) =>
  Math.max(0, Math.min(PAGE_LAST, Math.floor(address / PAGE_SIZE) * PAGE_SIZE));

export default function MemoryPanel({
  current, program, readWord,
}: {
  current: number;
  program: Program;
  readWord: (address: number) => number;
}) {
  const [follow, setFollow] = useState(true);
  const [manual, setManual] = useState(CODE_START);
  const [input, setInput] = useState('');
  const [error, setError] = useState(false);
  const page = pageOf(follow ? current : manual);
  const words = Array.from({ length: PAGE_SIZE / WORD_SIZE }, (_, index) => page + index * WORD_SIZE);

  function go(address: number) {
    setManual(pageOf(address));
    setFollow(false);
    setError(false);
  }

  return (
    <section className="work-panel memory-panel" aria-labelledby="memory-title">
      <header className="panel-heading">
        <h2 id="memory-title">Memoria <span className="heading-detail">64 KiB</span></h2>
        <label className="follow-control" title="Seguir la dirección de MAR">
          <input type="checkbox" checked={follow} onChange={({ currentTarget }) => {
            setManual(page);
            setFollow(currentTarget.checked);
            setError(false);
          }} />
          Seguir MAR
        </label>
      </header>
      <div className="memory-navigation">
        <div className="memory-sections">
          <button type="button" className="button small-button" onClick={() => go(CODE_START)}>Código</button>
          <button type="button" className="button small-button" onClick={() => go(DATA_START)}>Datos</button>
          <button type="button" className="button small-button" onClick={() => go(STACK_BASE - WORD_SIZE)}>Pila</button>
        </div>
        <form className="address-form" onSubmit={(event) => {
          event.preventDefault();
          const address = input.trim();
          const parsed = /^(?:0x[\da-f]+|\d+)$/i.test(address) ? Number(address) : NaN;
          if (!Number.isInteger(parsed) || parsed >= MEM_SIZE) {
            setError(true);
            return;
          }
          go(parsed);
          setInput('');
        }}>
          <input aria-label="Dirección en RAM" aria-invalid={error} placeholder={hex(page, 4)} value={input} onChange={(event) => {
            setInput(event.currentTarget.value);
            setError(false);
          }} />
          <button className="button icon-button" type="submit" aria-label="Ir a la dirección" title="Ir a la dirección"><Icon name="arrow" /></button>
        </form>
      </div>
      {error && <p className="address-error" role="alert">Ingresa una dirección entre 0x0000 y 0xFFFF.</p>}
      <table className="memory-table">
        <thead><tr><th scope="col">Dirección</th><th scope="col">Palabra</th><th scope="col">Instrucción</th></tr></thead>
        <tbody>
          {words.map((address) => {
            const word = readWord(address);
            const instruction = program.instructions[address / WORD_SIZE];
            const selected = address === current;
            return (
              <tr key={address} className={selected ? 'memory-active' : undefined} aria-current={selected ? 'true' : undefined}>
                <th scope="row">{hex(address, 4)}</th>
                <td>{hex(word)}</td>
                <td>{instruction?.word === word ? instruction.mnemonic : '—'}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className="panel-footer memory-footer">
        <span>{hex(page, 4)}–{hex(page + PAGE_SIZE - 1, 4)}</span>
        <div className="pager">
          <button className="button icon-button" type="button" disabled={page === 0} onClick={() => go(page - PAGE_SIZE)} aria-label="Página anterior"><Icon name="left" /></button>
          <button className="button icon-button" type="button" disabled={page === PAGE_LAST} onClick={() => go(page + PAGE_SIZE)} aria-label="Página siguiente"><Icon name="right" /></button>
        </div>
      </div>
    </section>
  );
}
