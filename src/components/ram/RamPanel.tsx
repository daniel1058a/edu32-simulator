import { disassemble, WORD_BYTES } from '../../core/isa';
import { RAM_WORDS } from '../../core/memory';

export interface RamPanelProps {
  words: readonly number[];
  currentAddress: number;
  binaryMode: boolean;
  onClear: () => void;
  attached?: boolean;
}

function fmtWord(value: number, binaryMode: boolean): string {
  if (binaryMode) return value.toString(2).padStart(16, '0');
  return `0x${value.toString(16).toUpperCase().padStart(4, '0')} (${value})`;
}

export default function RamPanel({ words, currentAddress, binaryMode, onClear, attached }: RamPanelProps) {
  const rows = Array.from({ length: RAM_WORDS }, (_, i) => i * WORD_BYTES);

  return (
    <section
      data-ram-panel="true"
      aria-label="Memoria RAM"
      className={`flex h-full flex-col bg-gray-200 p-3 text-gray-900 ${attached ? 'rounded-r-xl rounded-l-none border-l-0' : 'rounded-xl'}`}
    >
      <h2 className="mb-2 text-lg font-bold">RAM</h2>
      <div className="overflow-auto rounded border border-gray-400 bg-white" style={{ maxHeight: `${18 * 2}rem` }} tabIndex={0} aria-label="Tabla de memoria RAM">
        <table className="w-full border-collapse text-sm font-mono">
          <thead className="sticky top-0 bg-gray-100">
            <tr>
              <th scope="col" className="border-b border-gray-300 px-2 py-1 text-left text-orange-600">Dir.</th>
              <th scope="col" className="border-b border-gray-300 px-2 py-1 text-left">Valor</th>
              <th scope="col" className="border-b border-gray-300 px-2 py-1 text-left text-gray-600">Instrucción</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((addr, idx) => {
              const value = words[idx] ?? 0;
              const active = addr === currentAddress;
              return (
                <tr
                  key={addr}
                  data-ram-row={addr}
                  className={active ? 'bg-yellow-200' : idx % 2 ? 'bg-gray-50' : 'bg-white'}
                >
                  <td className="border-b border-gray-200 px-2 py-1 font-semibold text-orange-600">{addr}</td>
                  <td className="border-b border-gray-200 px-2 py-1">{fmtWord(value, binaryMode)}</td>
                  <td className="border-b border-gray-200 px-2 py-1 text-gray-700">{disassemble(value)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <button
        type="button"
        onClick={onClear}
        className="mt-2 self-start rounded bg-gray-700 px-3 py-1 text-sm font-semibold text-white hover:bg-gray-800 focus:outline-none focus:ring-2 focus:ring-gray-900"
        aria-label="Vaciar memoria RAM"
      >
        VACIAR
      </button>
    </section>
  );
}
