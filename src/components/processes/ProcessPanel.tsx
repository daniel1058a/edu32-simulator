import { useMemo, useState } from 'react';
import { ProcessState, type PCB } from '../../core/process';
import { EXAMPLES } from '../../state/CPUContext';

interface ProcessPanelProps {
  processes: PCB[];
  readyQueue: PCB[];
  currentPid: number | null;
  quantum: number;
  gantt: Array<{ pid: number; nombre: string; estado: ProcessState }>;
  onCreateFromExample: (name: string) => void;
  onSetQuantum: (q: number) => void;
  onTick: () => void;
  onStep: () => void;
}

function stateColor(state: ProcessState): string {
  switch (state) {
    case ProcessState.NUEVO:
      return 'bg-gray-300 text-gray-900';
    case ProcessState.LISTO:
      return 'bg-blue-200 text-blue-900';
    case ProcessState.EJECUTANDO:
      return 'bg-green-200 text-green-900';
    case ProcessState.BLOQUEADO:
      return 'bg-yellow-200 text-yellow-900';
    case ProcessState.TERMINADO:
      return 'bg-red-200 text-red-900';
    default:
      return 'bg-gray-200';
  }
}

export default function ProcessPanel(props: ProcessPanelProps) {
  const { processes, readyQueue, currentPid, quantum, gantt, onCreateFromExample, onSetQuantum, onTick, onStep } = props;
  const [example, setExample] = useState('');
  const exampleNames = useMemo(() => Object.keys(EXAMPLES), []);

  return (
    <section className="rounded-xl bg-gray-200 p-3 text-sm text-gray-900" aria-label="Panel de procesos">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <h3 className="font-bold">Procesos</h3>
        <label className="flex items-center gap-1">
          <span className="sr-only">Ejemplo para proceso</span>
          <select
            aria-label="Seleccionar ejemplo para crear proceso"
            className="rounded border border-gray-400 bg-white px-1 py-0.5 focus:outline-none focus:ring-2 focus:ring-blue-600"
            value={example}
            onChange={(e) => setExample(e.target.value)}
          >
            <option value="">Ejemplo...</option>
            {exampleNames.map((name) => (
              <option key={name} value={name}>{name}</option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className="rounded bg-blue-600 px-2 py-1 text-white hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-800 disabled:opacity-50"
          disabled={!example}
          aria-label="Crear proceso desde ejemplo seleccionado"
          onClick={() => { if (example) { onCreateFromExample(example); setExample(''); } }}
        >
          Crear proceso
        </button>
        <label className="ml-2 flex items-center gap-1">
          <span>Quantum</span>
          <input
            type="number"
            min={1}
            className="w-16 rounded border border-gray-400 px-1 py-0.5 focus:outline-none focus:ring-2 focus:ring-blue-600"
            value={quantum}
            aria-label="Quantum de planificación"
            onChange={(e) => onSetQuantum(Number(e.target.value) || 1)}
          />
        </label>
        <button type="button" className="rounded bg-gray-300 px-2 py-1 hover:bg-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-600" onClick={onStep} aria-label="Ejecutar paso de instrucción del planificador">Paso instrucción</button>
        <button type="button" className="rounded bg-gray-300 px-2 py-1 hover:bg-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-600" onClick={onTick} aria-label="Avanzar tick del planificador">Tick</button>
      </div>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <div>
          <h4 className="mb-1 font-semibold">Tabla de PCBs</h4>
          <div className="overflow-auto rounded border border-gray-400 bg-white">
            <table className="min-w-full text-xs">
              <thead className="bg-gray-100">
                <tr>
                  <th className="px-2 py-1 text-left">PID</th>
                  <th className="px-2 py-1 text-left">Nombre</th>
                  <th className="px-2 py-1 text-left">Estado</th>
                  <th className="px-2 py-1 text-left">PC</th>
                  <th className="px-2 py-1 text-left">ACC</th>
                  <th className="px-2 py-1 text-left">SP</th>
                  <th className="px-2 py-1 text-left">Q</th>
                  <th className="px-2 py-1 text-left">Base-Límite</th>
                </tr>
              </thead>
              <tbody>
                {processes.map((p) => (
                  <tr key={p.pid} className={p.pid === currentPid ? 'bg-green-50' : ''}>
                    <td className="px-2 py-1">{p.pid}</td>
                    <td className="px-2 py-1">{p.nombre}</td>
                    <td className="px-2 py-1"><span className={`rounded px-1 ${stateColor(p.estado)}`}>{p.estado}</span></td>
                    <td className="px-2 py-1">{p.pc}</td>
                    <td className="px-2 py-1">{p.acc}</td>
                    <td className="px-2 py-1">{p.sp}</td>
                    <td className="px-2 py-1">{p.quantumRestante}</td>
                    <td className="px-2 py-1">{p.base}-{p.limite}</td>
                  </tr>
                ))}
                {processes.length === 0 && (
                  <tr><td className="px-2 py-2 text-gray-500" colSpan={8}>Sin procesos</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="space-y-3">
          <div>
            <h4 className="mb-1 font-semibold">Cola de listos</h4>
            <div className="flex flex-wrap gap-1 rounded border border-gray-400 bg-white p-2 min-h-[40px]">
              {readyQueue.map((p) => (
                <span key={p.pid} className="rounded bg-blue-100 px-2 py-0.5 text-xs">[{p.pid}] {p.nombre}</span>
              ))}
              {readyQueue.length === 0 && <span className="text-xs text-gray-500">Vacía</span>}
            </div>
          </div>
          <div>
            <h4 className="mb-1 font-semibold">Línea de tiempo (Gantt)</h4>
            <div className="flex flex-wrap gap-1 rounded border border-gray-400 bg-white p-2 min-h-[40px]">
              {gantt.slice(-30).map((g, i) => (
                <div key={i} className={`rounded px-2 py-0.5 text-xs ${stateColor(g.estado)}`} title={g.estado}>
                  {g.pid}:{g.nombre}
                </div>
              ))}
              {gantt.length === 0 && <span className="text-xs text-gray-500">Sin ejecución</span>}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
