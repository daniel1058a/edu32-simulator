import { useMemo } from 'react';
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

  return (
    <header className="flex flex-wrap items-center gap-2 rounded-xl bg-gray-200 p-2 text-sm text-gray-900">
      <span className="mr-2 font-bold">Simulador de CPU</span>
      <button type="button" className="rounded bg-gray-300 px-2 py-1 hover:bg-gray-400" title="Manual (no disponible)">
        Manual
      </button>
      <label className="flex items-center gap-1">
        <span className="font-semibold">Ejemplos</span>
        <select
          className="rounded border border-gray-400 bg-white px-1 py-0.5"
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
      <button
        type="button"
        className="rounded bg-gray-300 px-2 py-1 hover:bg-gray-400"
        onClick={() => actions.assemble()}
        title="Ensamblar y cargar el programa"
      >
        Cargar
      </button>
      <button
        type="button"
        className="rounded bg-gray-300 px-2 py-1 hover:bg-gray-400"
        onClick={() => {
          const blob = new Blob([state.source], { type: 'text/plain;charset=utf-8' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = 'programa.asm';
          a.click();
          URL.revokeObjectURL(url);
        }}
      >
        Guardar
      </button>
      <button type="button" className="rounded bg-gray-300 px-2 py-1 hover:bg-gray-400" title="Configuraciones (no disponible)">
        Configuraciones
      </button>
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
