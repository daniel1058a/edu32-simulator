import { WORD_BYTES } from '../../core/isa';
import { RAM_LAST_ADDRESS } from '../../core/memory';

export interface StackPanelProps {
  sp: number;
  words: readonly number[];
  binaryMode: boolean;
}

function fmt(value: number, binaryMode: boolean): string {
  if (binaryMode) return value.toString(2).padStart(16, '0');
  return `${value} (0x${(value & 0xffff).toString(16).toUpperCase().padStart(4, '0')})`;
}

export default function StackPanel({ sp, words, binaryMode }: StackPanelProps) {
  const entries: { address: number; value: number }[] = [];
  // Pila crece hacia abajo: valores válidos desde SP hasta RAM_LAST_ADDRESS inclusive (en pasos de 2)
  for (let addr = sp; addr <= RAM_LAST_ADDRESS; addr += WORD_BYTES) {
    const idx = addr / WORD_BYTES;
    if (idx >= 0 && idx < words.length) {
      entries.push({ address: addr, value: words[idx] });
    }
  }

  return (
    <section className="rounded-xl bg-gray-200 p-3 text-gray-900" aria-label="Pila">
      <h2 className="mb-2 text-lg font-bold">Pila</h2>
      <div className="mb-2 text-sm">
        <span className="font-semibold">SP: </span>
        <span className="font-mono">{sp}</span>
      </div>
      <div className="max-h-48 overflow-auto rounded border border-gray-400 bg-white" tabIndex={0} aria-label="Contenido de la pila">
        {entries.length === 0 ? (
          <div className="p-2 text-sm text-gray-600">Pila vacía</div>
        ) : (
          <table className="w-full border-collapse text-sm font-mono">
            <thead className="sticky top-0 bg-gray-100">
              <tr>
                <th scope="col" className="border-b border-gray-300 px-2 py-1 text-left">Dir.</th>
                <th scope="col" className="border-b border-gray-300 px-2 py-1 text-left">Valor</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((e) => (
                <tr key={e.address} className={e.address === sp ? 'bg-yellow-100' : ''}>
                  <td className="border-b border-gray-200 px-2 py-1 text-orange-600">{e.address}</td>
                  <td className="border-b border-gray-200 px-2 py-1">{fmt(e.value, binaryMode)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}
