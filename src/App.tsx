import { useMemo, useRef, useState } from 'react';
import CpuDatapath from './components/datapath/CpuDatapath';
import RamPanel from './components/ram/RamPanel';
import ControlBar from './components/controls/ControlBar';
import CodeEditor from './components/editor/CodeEditor';
import StackPanel from './components/stack/StackPanel';
import AluPanel from './components/alu-panel/AluPanel';
import ProcessPanel from './components/processes/ProcessPanel';
import { CPUProvider, EXAMPLES, useCPUActions, useCPUState } from './state/CPUContext';

function TopBar() {
  const actions = useCPUActions();
  const state = useCPUState();
  const exampleNames = useMemo(() => Object.keys(EXAMPLES), []);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [fileName, setFileName] = useState('programa.asm');

  const openSettings = () => setShowSettings(true);
  const closeSettings = () => setShowSettings(false);

  return (
    <header className="flex flex-wrap items-center gap-2 rounded-xl bg-gray-200 p-2 text-sm text-gray-900" aria-label="Barra superior">
      <span className="mr-2 font-bold">Simulador de CPU</span>
      <button type="button" className="rounded bg-gray-300 px-2 py-1 hover:bg-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-600" title="Manual (no disponible)" aria-label="Manual">
        Manual
      </button>
      <label className="flex items-center gap-1">
        <span className="font-semibold">Ejemplos</span>
        <select
          aria-label="Seleccionar ejemplo precargado"
          className="rounded border border-gray-400 bg-white px-1 py-0.5 focus:outline-none focus:ring-2 focus:ring-blue-600"
          defaultValue=""
          onChange={(e) => {
            if (e.target.value) actions.loadExample(e.target.value);
            e.target.value = '';
          }}
        >
          <option value="">Cargar ejemplo...</option>
          {exampleNames.map((name) => (
            <option key={name} value={name}>{name}</option>
          ))}
        </select>
      </label>

      <input
        ref={fileInputRef}
        type="file"
        accept=".asm,text/plain"
        className="hidden"
        aria-label="Seleccionar archivo .asm"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          const text = await file.text();
          setFileName(file.name || 'programa.asm');
          actions.loadProgramFile(text);
          e.target.value = '';
        }}
      />
      <button
        type="button"
        className="rounded bg-gray-300 px-2 py-1 hover:bg-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
        onClick={() => fileInputRef.current?.click()}
        title="Cargar programa desde archivo .asm"
        aria-label="Cargar archivo .asm"
      >
        Cargar
      </button>
      <button
        type="button"
        className="rounded bg-gray-300 px-2 py-1 hover:bg-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
        onClick={() => actions.assemble()}
        title="Ensamblar y cargar el programa en la CPU"
        aria-label="Ensamblar programa"
      >
        Ensamblar
      </button>
      <button
        type="button"
        className="rounded bg-gray-300 px-2 py-1 hover:bg-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
        onClick={() => {
          const blob = new Blob([state.source], { type: 'text/plain;charset=utf-8' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = fileName.endsWith('.asm') ? fileName : `${fileName}.asm`;
          a.click();
          URL.revokeObjectURL(url);
        }}
        aria-label="Guardar programa en archivo .asm"
      >
        Guardar
      </button>
      <button
        type="button"
        className="rounded bg-gray-300 px-2 py-1 hover:bg-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
        title="Configuraciones"
        aria-label="Abrir configuraciones"
        onClick={openSettings}
      >
        Configuraciones
      </button>

      {showSettings ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-label="Configuraciones">
          <div className="w-full max-w-md rounded-xl bg-white p-4 text-gray-900 shadow-lg">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-lg font-bold">Configuraciones</h2>
              <button type="button" className="rounded px-2 py-1 hover:bg-gray-200" onClick={closeSettings} aria-label="Cerrar configuraciones">✕</button>
            </div>
            <div className="space-y-3 text-sm">
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Tamaño de pila (SP inicial, dirección par 0-254)</span>
                <input
                  type="number"
                  min={0}
                  max={254}
                  step={2}
                  defaultValue={state.stackInitial}
                  className="rounded border border-gray-400 px-2 py-1"
                  aria-label="SP inicial"
                  onBlur={(e) => actions.setStackInitial(Number(e.target.value))}
                />
                <span className="text-xs text-gray-600">Al cambiar se reinicia la CPU y el planificador.</span>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Quantum (instrucciones)</span>
                <input
                  type="number"
                  min={1}
                  defaultValue={state.scheduler.quantum}
                  className="rounded border border-gray-400 px-2 py-1"
                  aria-label="Quantum del planificador"
                  onBlur={(e) => actions.schedulerSetQuantum(Number(e.target.value) || 1)}
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Velocidad ({state.speed.toFixed(2)}x)</span>
                <input
                  type="range"
                  min={0.25}
                  max={5}
                  step={0.25}
                  value={state.speed}
                  onChange={(e) => actions.setSpeed(Number(e.target.value))}
                  aria-label="Velocidad de ejecución"
                />
              </label>
            </div>
            <div className="mt-4 flex justify-end">
              <button type="button" className="rounded bg-blue-600 px-3 py-1 font-semibold text-white hover:bg-blue-700" onClick={closeSettings}>Cerrar</button>
            </div>
          </div>
        </div>
      ) : null}
    </header>
  );
}

function Simulator() {
  const state = useCPUState();
  const actions = useCPUActions();

  return (
    <div className="flex min-h-screen flex-col gap-3 bg-gray-400 p-3">
      <TopBar />

      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-0 rounded-xl bg-gray-500 p-2 lg:flex-row lg:items-stretch">
          <div className="min-w-0 flex-1">
            <CpuDatapath state={state.datapath} onFlowEnd={actions.onFlowEnd} speed={state.speed} />
          </div>
          <div className="w-full shrink-0 lg:w-[360px]">
            <RamPanel
              words={state.ramWords}
              currentAddress={state.cpuSnapshot.pc}
              binaryMode={state.binaryMode}
              onClear={actions.clearRam}
              attached
            />
          </div>
        </div>

        <ProcessPanel
          processes={state.scheduler.processes}
          readyQueue={state.scheduler.readyQueue}
          currentPid={state.scheduler.currentPid}
          quantum={state.scheduler.quantum}
          gantt={state.scheduler.gantt}
          onCreateFromExample={actions.schedulerCreateFromExample}
          onSetQuantum={actions.schedulerSetQuantum}
          onTick={actions.schedulerTick}
          onStep={actions.schedulerStep}
        />

        <div className="grid grid-cols-1 gap-3 xl:grid-cols-3">
          <CodeEditor source={state.source} onChange={actions.setSource} errors={state.errors} />
          <StackPanel sp={state.cpuSnapshot.sp} words={state.ramWords} binaryMode={state.binaryMode} />
          <AluPanel lastEvent={state.lastEvent} />
        </div>
      </div>

      <ControlBar
        onLoadProgram={() => actions.assemble()}
        onRun={actions.run}
        onReset={actions.reset}
        onStepInstruction={actions.stepInstruction}
        onStepMicro={actions.stepMicro}
        speed={state.speed}
        onSpeedChange={actions.setSpeed}
        binaryMode={state.binaryMode}
        onBinaryModeChange={actions.setBinaryMode}
        animations={state.animations}
        onAnimationsChange={actions.setAnimations}
        running={state.running}
        halted={state.halted}
        flowPending={state.flowPending}
      />
    </div>
  );
}

export default function App() {
  return (
    <CPUProvider>
      <Simulator />
    </CPUProvider>
  );
}
