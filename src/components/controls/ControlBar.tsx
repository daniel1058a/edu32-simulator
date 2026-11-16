export interface ControlBarProps {
  onLoadProgram: () => void;
  onRun: () => void;
  onReset: () => void;
  onStepInstruction: () => void;
  onStepMicro: () => void;
  speed: number;
  onSpeedChange: (value: number) => void;
  binaryMode: boolean;
  onBinaryModeChange: (value: boolean) => void;
  animations: boolean;
  onAnimationsChange: (value: boolean) => void;
  running: boolean;
  halted: boolean;
  flowPending?: boolean;
}

export default function ControlBar(props: ControlBarProps) {
  const busy = props.running || props.halted || !!props.flowPending;
  return (
    <footer className="rounded-xl bg-gray-200 p-3 text-sm text-gray-900" aria-label="Controles de ejecución">
      <div className="flex flex-wrap items-end gap-4">
        <fieldset className="rounded border border-gray-400 p-2">
          <legend className="px-1 font-semibold">Programa</legend>
          <div className="flex gap-2">
            <button type="button" onClick={props.onLoadProgram} className="rounded bg-blue-600 px-3 py-1 font-semibold text-white hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-800" aria-label="Cargar programa en la CPU">
              Cargar programa
            </button>
            <button type="button" onClick={props.onRun} disabled={busy} className="rounded bg-green-600 px-3 py-1 font-semibold text-white hover:bg-green-700 focus:outline-none focus:ring-2 focus:ring-green-800 disabled:opacity-50" aria-label="Ejecutar programa">
              Ejecutar
            </button>
          </div>
        </fieldset>

        <fieldset className="rounded border border-gray-400 p-2">
          <legend className="px-1 font-semibold">Instrucción</legend>
          <button type="button" onClick={props.onStepInstruction} disabled={busy} className="rounded bg-indigo-600 px-3 py-1 font-semibold text-white hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-800 disabled:opacity-50" aria-label="Siguiente instrucción">
            Siguiente
          </button>
        </fieldset>

        <fieldset className="rounded border border-gray-400 p-2">
          <legend className="px-1 font-semibold">Micro paso</legend>
          <div className="flex gap-2">
            <button type="button" onClick={props.onReset} className="rounded bg-gray-700 px-3 py-1 font-semibold text-white hover:bg-gray-800 focus:outline-none focus:ring-2 focus:ring-gray-900" aria-label="Reiniciar CPU">
              Reiniciar
            </button>
            <button type="button" onClick={props.onRun} disabled={busy} className="rounded bg-green-600 px-3 py-1 font-semibold text-white hover:bg-green-700 focus:outline-none focus:ring-2 focus:ring-green-800 disabled:opacity-50" aria-label="Ejecutar desde micro paso">
              Ejecutar
            </button>
            <button type="button" onClick={props.onStepMicro} disabled={busy} className="rounded bg-teal-600 px-3 py-1 font-semibold text-white hover:bg-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-800 disabled:opacity-50" aria-label="Siguiente micro paso">
              Siguiente
            </button>
          </div>
        </fieldset>

        <label className="flex min-w-[200px] flex-col gap-1 font-semibold" htmlFor="velocidad-control">
          Velocidad
          <input
            id="velocidad-control"
            type="range"
            min={0.25}
            max={5}
            step={0.25}
            value={props.speed}
            onChange={(e) => props.onSpeedChange(Number(e.target.value))}
            aria-label="Velocidad de animación"
          />
          <span className="text-xs font-normal text-gray-700">{props.speed.toFixed(2)}x</span>
        </label>

        <label className="flex items-center gap-2 font-semibold">
          <input type="checkbox" checked={props.binaryMode} onChange={(e) => props.onBinaryModeChange(e.target.checked)} aria-label="Mostrar valores en binario" />
          Binario
        </label>
        <label className="flex items-center gap-2 font-semibold">
          <input type="checkbox" checked={props.animations} onChange={(e) => props.onAnimationsChange(e.target.checked)} aria-label="Activar animaciones" />
          Animaciones
        </label>
      </div>
    </footer>
  );
}
