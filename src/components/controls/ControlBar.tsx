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
}

export default function ControlBar(props: ControlBarProps) {
  return (
    <footer className="rounded-xl bg-gray-200 p-3 text-sm text-gray-900">
      <div className="flex flex-wrap items-end gap-4">
        <fieldset className="rounded border border-gray-400 p-2">
          <legend className="px-1 font-semibold">Programa</legend>
          <div className="flex gap-2">
            <button type="button" onClick={props.onLoadProgram} className="rounded bg-blue-600 px-3 py-1 font-semibold text-white hover:bg-blue-700">
              Cargar programa
            </button>
            <button type="button" onClick={props.onRun} disabled={props.running || props.halted} className="rounded bg-green-600 px-3 py-1 font-semibold text-white hover:bg-green-700 disabled:opacity-50">
              Ejecutar
            </button>
          </div>
        </fieldset>

        <fieldset className="rounded border border-gray-400 p-2">
          <legend className="px-1 font-semibold">Instrucción</legend>
          <button type="button" onClick={props.onStepInstruction} disabled={props.running || props.halted} className="rounded bg-indigo-600 px-3 py-1 font-semibold text-white hover:bg-indigo-700 disabled:opacity-50">
            Siguiente
          </button>
        </fieldset>

        <fieldset className="rounded border border-gray-400 p-2">
          <legend className="px-1 font-semibold">Micro paso</legend>
          <div className="flex gap-2">
            <button type="button" onClick={props.onReset} className="rounded bg-gray-700 px-3 py-1 font-semibold text-white hover:bg-gray-800">
              Reiniciar
            </button>
            <button type="button" onClick={props.onRun} disabled={props.running || props.halted} className="rounded bg-green-600 px-3 py-1 font-semibold text-white hover:bg-green-700 disabled:opacity-50">
              Ejecutar
            </button>
            <button type="button" onClick={props.onStepMicro} disabled={props.running || props.halted} className="rounded bg-teal-600 px-3 py-1 font-semibold text-white hover:bg-teal-700 disabled:opacity-50">
              Siguiente
            </button>
          </div>
        </fieldset>

        <label className="flex min-w-[200px] flex-col gap-1 font-semibold">
          Velocidad
          <input
            type="range"
            min={0.25}
            max={5}
            step={0.25}
            value={props.speed}
            onChange={(e) => props.onSpeedChange(Number(e.target.value))}
          />
          <span className="text-xs font-normal text-gray-700">{props.speed.toFixed(2)}x</span>
        </label>

        <label className="flex items-center gap-2 font-semibold">
          <input type="checkbox" checked={props.binaryMode} onChange={(e) => props.onBinaryModeChange(e.target.checked)} />
          Binario
        </label>
        <label className="flex items-center gap-2 font-semibold">
          <input type="checkbox" checked={props.animations} onChange={(e) => props.onAnimationsChange(e.target.checked)} />
          Animaciones
        </label>
      </div>
    </footer>
  );
}
