import { useMemo, useState } from 'react';
import type { MicroStepEvent } from '../../core/cpu';
import { ALU_OPS } from '../../core/alu';
import { OPCODES } from '../../core/isa';
import { EXAMPLES, useCPUActions } from '../../state/CPUContext';
import aluDesbordamiento from '../../examples/alu-desbordamiento.asm?raw';
import aluAcarreo from '../../examples/alu-acarreo.asm?raw';
import aluDesplazamientos from '../../examples/alu-desplazamientos.asm?raw';
import aluRotaciones from '../../examples/alu-rotaciones.asm?raw';

export interface AluPanelProps {
  lastEvent: MicroStepEvent | null;
}

const ALU_EXAMPLES: Readonly<Record<string, string>> = {
  'alu-desbordamiento': aluDesbordamiento,
  'alu-acarreo': aluAcarreo,
  'alu-desplazamientos': aluDesplazamientos,
  'alu-rotaciones': aluRotaciones,
  ...(EXAMPLES['alu-desbordamiento'] ? {} : {}),
};

function toHex16(value: number): string {
  return `0x${(value & 0xffff).toString(16).toUpperCase().padStart(4, '0')}`;
}

function toBin16(value: number): string {
  return (value & 0xffff).toString(2).padStart(16, '0');
}

function toSigned16(value: number): number {
  const v = value & 0xffff;
  return v & 0x8000 ? v - 0x10000 : v;
}

function opLabel(op: string): string {
  if (op === 'NINGUNA') return 'Ninguna';
  if (op === 'PASS') return 'PASS (transferencia)';
  return op;
}

function resultForEvent(event: MicroStepEvent): number | null {
  if (event.phase !== 'EXECUTE') return null;
  if (event.aluOp === 'NINGUNA') return null;
  return event.aluResult & 0xffff;
}

function explainZ(result: number, z: 0 | 1): string {
  return z === 1
    ? 'Z=1 porque el resultado es 0.'
    : `Z=0 porque el resultado (${result}) no es 0.`;
}

function explainN(result: number, n: 0 | 1): string {
  return n === 1
    ? `N=1 porque el bit 15 del resultado es 1 (${toHex16(result)} es negativo en complemento a dos).`
    : `N=0 porque el bit 15 del resultado es 0 (${toHex16(result)} no es negativo en complemento a dos).`;
}

function explainC(op: string, c: 0 | 1): string {
  if (op === 'ADD' || op === 'INC') {
    return c === 1
      ? 'C=1 porque la suma produjo acarreo de salida en 16 bits.'
      : 'C=0 porque la suma no produjo acarreo de salida.';
  }
  if (op === 'SUB' || op === 'CMP' || op === 'DEC' || op === 'NEG') {
    return c === 1
      ? 'C=1 porque hubo préstamo (operando A < operando B en sin signo).'
      : 'C=0 porque no hubo préstamo (operando A >= operando B en sin signo).';
  }
  if (['SHL', 'SHR', 'SAR', 'ROL', 'ROR'].includes(op)) {
    return c === 1
      ? 'C=1 porque el último bit expulsado por el desplazamiento/rotación fue 1.'
      : 'C=0 porque el último bit expulsado fue 0 (o no hubo desplazamiento efectivo).';
  }
  if (op === 'MUL') {
    return c === 1
      ? 'C=1 porque el producto no cabe en 16 bits sin signo.'
      : 'C=0 porque el producto cabe en 16 bits sin signo.';
  }
  return c === 1
    ? 'C=1 según el resultado emitido por la ALU.'
    : 'C=0 según el resultado emitido por la ALU.';
}

function explainV(op: string, v: 0 | 1): string {
  if (op === 'ADD' || op === 'INC') {
    return v === 1
      ? 'V=1 porque la suma de dos valores con signo produjo desbordamiento.'
      : 'V=0 porque no hubo desbordamiento con signo en la suma.';
  }
  if (op === 'SUB' || op === 'CMP' || op === 'DEC' || op === 'NEG') {
    return v === 1
      ? 'V=1 porque la resta produjo desbordamiento con signo.'
      : 'V=0 porque no hubo desbordamiento con signo en la resta.';
  }
  if (op === 'MUL') {
    return v === 1
      ? 'V=1 porque el producto no cabe en 16 bits con signo.'
      : 'V=0 porque el producto cabe en 16 bits con signo.';
  }
  return v === 1
    ? 'V=1 según el resultado emitido por la ALU.'
    : 'V=0 según el resultado emitido por la ALU.';
}

const OP_DESCRIPTIONS: Record<string, string> = {
  PASS: 'Transferencia: deja pasar B (LDA/POP).',
  ADD: 'Suma ACC + op.',
  SUB: 'Resta ACC - op.',
  MUL: 'Multiplicación ACC × op (16 bits bajos).',
  DIV: 'División entera con signo ACC ÷ op.',
  MOD: 'Resto con signo ACC mod op.',
  AND: 'AND bit a bit.',
  OR: 'OR bit a bit.',
  XOR: 'XOR bit a bit.',
  NOT: 'NOT bit a bit de ACC.',
  NEG: 'Negación en complemento a dos.',
  SHL: 'Desplazamiento lógico a la izquierda.',
  SHR: 'Desplazamiento lógico a la derecha.',
  SAR: 'Desplazamiento aritmético a la derecha.',
  ROL: 'Rotación a la izquierda.',
  ROR: 'Rotación a la derecha.',
  CMP: 'Compara (ACC - op), descarta resultado.',
  INC: 'Incrementa ACC en 1.',
  DEC: 'Decrementa ACC en 1.',
};

function flagsOf(op: string): string {
  const info = OPCODES.find((o) => o.mnemonic === op);
  if (!info) return '-';
  return info.flags.length ? info.flags.join(' ') : '-';
}

export default function AluPanel({ lastEvent }: AluPanelProps) {
  const actions = useCPUActions();
  const [selectedExample, setSelectedExample] = useState<string>('');

  const execEvent = lastEvent && lastEvent.phase === 'EXECUTE' ? lastEvent : null;
  const result = execEvent ? resultForEvent(execEvent) : null;
  const flags = execEvent ? execEvent.snapshot.sw : null;

  const availableAluExamples = useMemo(() => Object.keys(ALU_EXAMPLES), []);

  const loadAluExample = (name: string) => {
    const source = ALU_EXAMPLES[name];
    if (!source) return;
    actions.setSource(source);
    actions.assemble(source);
  };

  return (
    <section className="rounded-xl bg-gray-200 p-3 text-gray-900">
      <h2 className="mb-2 text-lg font-bold">Panel ALU</h2>

      <div className="mb-3 rounded border border-gray-400 bg-white p-2 text-sm">
        <div className="mb-1 font-semibold">Micropaso de EXECUTE</div>
        {execEvent ? (
          <div className="space-y-1">
            <div>
              <span className="font-semibold">Micropaso:</span> {execEvent.id} ({execEvent.phase})
            </div>
            <div>
              <span className="font-semibold">Operación:</span> {opLabel(execEvent.aluOp)}
            </div>
            <div>
              <span className="font-semibold">Operando A:</span> {execEvent.aluA} ({toHex16(execEvent.aluA)},{' '}
              {toBin16(execEvent.aluA)}, con signo {toSigned16(execEvent.aluA)})
            </div>
            <div>
              <span className="font-semibold">Operando B:</span> {execEvent.aluB} ({toHex16(execEvent.aluB)},{' '}
              {toBin16(execEvent.aluB)}, con signo {toSigned16(execEvent.aluB)})
            </div>
            <div>
              <span className="font-semibold">Resultado:</span>{' '}
              {result !== null
                ? `${result} (${toHex16(result)}, ${toBin16(result)}, con signo ${toSigned16(result)})`
                : '-'}
            </div>
            <div className="mt-2 font-semibold">Banderas (SW tras el micropaso) y explicación</div>
            {flags && result !== null ? (
              <ul className="list-disc space-y-1 pl-5">
                <li>
                  <span className="font-mono font-semibold">Z={flags.z}</span>: {explainZ(result, flags.z)}
                </li>
                <li>
                  <span className="font-mono font-semibold">N={flags.n}</span>: {explainN(result, flags.n)}
                </li>
                <li>
                  <span className="font-mono font-semibold">C={flags.c}</span>: {explainC(execEvent.aluOp, flags.c)}
                </li>
                <li>
                  <span className="font-mono font-semibold">V={flags.v}</span>: {explainV(execEvent.aluOp, flags.v)}
                </li>
              </ul>
            ) : (
              <div className="text-gray-600">No hay operación de ALU en este micropaso de EXECUTE.</div>
            )}
          </div>
        ) : (
          <div className="text-gray-600">
            Sin micropaso de EXECUTE activo. Avanza hasta un micropaso E1/E2 para ver la ALU.
          </div>
        )}
      </div>

      <div className="mb-3 rounded border border-gray-400 bg-white p-2 text-sm">
        <div className="mb-1 font-semibold">Ejemplos de ALU</div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            className="rounded border border-gray-400 px-2 py-1"
            value={selectedExample}
            onChange={(e) => setSelectedExample(e.target.value)}
          >
            <option value="">Seleccionar ejemplo...</option>
            {availableAluExamples.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="rounded bg-gray-700 px-2 py-1 font-semibold text-white hover:bg-gray-800 disabled:opacity-50"
            disabled={!selectedExample}
            onClick={() => {
              if (selectedExample) loadAluExample(selectedExample);
            }}
          >
            Cargar ejemplo
          </button>
        </div>
      </div>

      <div className="rounded border border-gray-400 bg-white p-2 text-sm">
        <div className="mb-1 font-semibold">Tabla de referencia de operaciones ALU</div>
        <div className="max-h-56 overflow-auto">
          <table className="w-full border-collapse text-xs">
            <thead className="sticky top-0 bg-gray-100">
              <tr>
                <th className="border-b border-gray-300 px-2 py-1 text-left">Operación</th>
                <th className="border-b border-gray-300 px-2 py-1 text-left">Descripción</th>
                <th className="border-b border-gray-300 px-2 py-1 text-left">Banderas</th>
              </tr>
            </thead>
            <tbody>
              {ALU_OPS.map((op) => (
                <tr key={op}>
                  <td className="border-b border-gray-200 px-2 py-1 font-mono font-semibold">{op}</td>
                  <td className="border-b border-gray-200 px-2 py-1">{OP_DESCRIPTIONS[op] ?? '-'}</td>
                  <td className="border-b border-gray-200 px-2 py-1 font-mono">{flagsOf(op)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
