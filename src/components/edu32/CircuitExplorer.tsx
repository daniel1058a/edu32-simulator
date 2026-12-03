import { useState } from 'react';
import { inputWidths, sourceKey, type CircuitNode, type CircuitStage } from '../../core/edu32/circuit';
import { dFlipFlop, dFlipFlopEvaluator, fullAdder, fullAdderEvaluator } from '../../core/edu32/referenceCircuits';
import CircuitDiagram, { binaryValue, primitiveNames } from './CircuitDiagram';
import type { FlowSettings } from './FlowLayer';
import { observeFullAdder } from './circuitObservation';
import type { SimulatorFrame } from './simulatorView';

export const circuits = {
  adder: {
    title: 'Sumador completo de un bit',
    circuit: fullAdder,
    evaluator: fullAdderEvaluator,
    explanation: 'Primero se calculan A XOR B y A AND B. La suma es el XOR del primer resultado con Cin. Cout se activa si A y B valen 1, o si Cin vale 1 y A y B son distintos.',
  },
  flipFlop: {
    title: 'Flip-flop D de un bit',
    circuit: dFlipFlop,
    evaluator: dFlipFlopEvaluator,
    explanation: 'El flanco ascendente de reloj captura D en Q. Mientras el reloj se mantiene alto, o al bajar, Q conserva su valor.',
  },
} as const;

export type CircuitId = keyof typeof circuits;
type Mode = 'execution' | 'lab';

function zeroInputs(id: CircuitId) {
  return Object.fromEntries(Object.keys(circuits[id].circuit.inputs).map((port) => [port, 0]));
}

export function GateDetails({ node, stage, bit, clock }: {
  node: CircuitNode;
  stage?: CircuitStage;
  bit: number | null;
  clock: boolean | undefined;
}) {
  const inputs = Object.entries(inputWidths(node)).map(([port, width]) => ({
    port, width, value: stage?.signals[sourceKey(node.inputs[port])],
  }));
  const outputWidths = node.kind === 'circuit'
    ? Object.entries(node.circuit.outputs).map(([port, out]) => [port, out.width] as const)
    : [['out', node.width] as const];

  return (
    <section className="gate-detail" aria-label="Detalle del elemento">
      <p>{primitiveNames[node.kind]} <code>{node.id}</code>. Los valores corresponden a la etapa seleccionada.</p>
      <dl className="explorer-values">
        {inputs.map(({ port, width, value }) => (
          <div key={port}><dt>Entrada {port} · {width} bit(s)</dt><dd>{binaryValue(value, width, bit)}</dd></div>
        ))}
        {node.kind === 'DFF' && (
          <div><dt>Reloj · 1 bit</dt><dd>{clock === undefined ? 'No disponible' : Number(clock)}</dd></div>
        )}
        {outputWidths.map(([port, width]) => (
          <div key={port}><dt>Salida {node.kind === 'DFF' ? 'Q' : port} · {width} bit(s)</dt>
            <dd>{binaryValue(stage?.signals[sourceKey({ node: node.id, port })], width, bit)}</dd></div>
        ))}
      </dl>
    </section>
  );
}

export default function CircuitExplorer({ circuitId, gate, frame, onInspect, flowSettings }: {
  circuitId: CircuitId;
  gate: string | undefined;
  frame: SimulatorFrame;
  onInspect: (node: CircuitNode) => void;
  flowSettings: FlowSettings;
}) {
  const { circuit, evaluator, explanation } = circuits[circuitId];
  const [mode, setMode] = useState<Mode>('execution');
  const [lab, setLab] = useState(() => ({ inputs: zeroInputs(circuitId), storage: evaluator.initialStorage() }));
  const [revision, setRevision] = useState(0);
  const [cursor, setCursor] = useState<{ source: string; index: number }>();
  const [bit, setBit] = useState<number | null>(null);
  const observation = circuitId === 'adder' ? observeFullAdder(frame) : null;
  const source = mode === 'lab' ? 'lab' : observation?.id;
  const evaluation = mode === 'lab'
    ? evaluator.evaluate(lab.inputs, lab.storage)
    : observation ? evaluator.evaluate(observation.inputs) : undefined;
  const levels = evaluator.levels;
  const lastStage = levels.length - 1;
  const index = source && cursor?.source === source ? cursor.index : 0;
  const stage = evaluation?.stages[index];
  const inspected = circuit.nodes.find(({ id }) => id === gate);
  const widths = [
    ...Object.values(circuit.inputs),
    ...Object.values(circuit.outputs).map(({ width }) => width),
    ...circuit.nodes.flatMap((node) => Object.values(inputWidths(node))),
  ];
  const maxWidth = Math.max(1, ...widths);

  function selectStage(next: number) {
    if (source) setCursor({ source, index: next });
  }

  function changeMode(next: Mode) {
    setMode(next);
    setCursor(undefined);
  }

  function setInput(port: string, value: number) {
    setLab({ ...lab, inputs: { ...lab.inputs, [port]: value } });
    setRevision((value) => value + 1);
    setCursor(undefined);
  }

  function toggleClock() {
    setLab({ ...lab, storage: evaluator.evaluate(lab.inputs, lab.storage, !lab.storage.clock).storage });
    setRevision((value) => value + 1);
    setCursor(undefined);
  }

  const matches = observation && evaluation
    ? evaluation.outputs.Sum === observation.outputs.Sum && evaluation.outputs.Cout === observation.outputs.Cout
    : false;

  return (
    <div className="circuit-view">
      <div className="circuit-tools">
        <label>Modalidad <select value={mode} onChange={(event) => changeMode(event.currentTarget.value === 'lab' ? 'lab' : 'execution')}>
          <option value="execution">Ejecución · solo lectura</option>
          <option value="lab">Laboratorio</option>
        </select></label>
        {mode === 'lab' && <button className="button" type="button" onClick={() => {
          setLab({ inputs: zeroInputs(circuitId), storage: evaluator.initialStorage() });
          setRevision((value) => value + 1);
          setCursor(undefined);
        }}>Reiniciar laboratorio</button>}
      </div>

      {mode === 'execution' && (observation
        ? <p className="circuit-context">
          {observation.mnemonic} · bit 0 de la ALU · micropaso {observation.sequence}. Cin = 0 al inicio de la suma.
        </p>
        : <p className="circuit-context">{
          circuitId === 'adder'
            ? 'Entradas no disponibles. Detén la CPU en E1 o W1 de ADD o ADDI, o abre el laboratorio.'
            : 'Entradas no disponibles. La traza de CPU no expone el reloj de este elemento. Puedes evaluarlo en el laboratorio.'
        }</p>)}

      {mode === 'lab' && (
        <div className="circuit-tools">
          {Object.entries(circuit.inputs).map(([port, width]) => (
            <label key={port}>{port} {width === 1
              ? <select value={lab.inputs[port]} onChange={(event) => setInput(port, Number(event.currentTarget.value))}>
                <option value={0}>0</option><option value={1}>1</option>
              </select>
              : <input type="number" min={0} max={2 ** width - 1} defaultValue={lab.inputs[port]}
                onBlur={(event) => {
                  const value = event.currentTarget.valueAsNumber;
                  if (Number.isInteger(value) && value >= 0 && value < 2 ** width) setInput(port, value);
                  else event.currentTarget.value = String(lab.inputs[port]);
                }} key={lab.inputs[port]} />
            }</label>
          ))}
          {circuitId === 'flipFlop' && (
            <button className="button" type="button" onClick={toggleClock}>
              Reloj = {Number(lab.storage.clock)} · {lab.storage.clock ? 'Bajar' : 'Subir'}
            </button>
          )}
        </div>
      )}

      <div className="circuit-tools" aria-label="Propagación lógica">
        <button className="button" type="button" disabled={!evaluation || index === 0} onClick={() => selectStage(index - 1)}>Etapa anterior</button>
        <button className="button" type="button" disabled={!evaluation || index === lastStage}
          onClick={() => selectStage(index + 1)}>Siguiente etapa</button>
        <button className="button" type="button" disabled={!evaluation || index === lastStage}
          onClick={() => selectStage(lastStage)}>Evaluar completo</button>
        <span aria-live="polite">{evaluation ? `Etapa ${index} de ${lastStage}` : 'Etapa no disponible'}</span>
        {maxWidth > 1 && <label>Vista de señal <select value={bit ?? 'word'} onChange={(event) =>
          setBit(event.currentTarget.value === 'word' ? null : Number(event.currentTarget.value))}>
          <option value="word">Palabra completa</option>
          {Array.from({ length: maxWidth }, (_, index) => <option key={index} value={index}>Bit {index}</option>)}
        </select></label>}
      </div>

      {inspected && <GateDetails node={inspected} stage={stage} bit={bit} clock={mode === 'lab' ? lab.storage.clock : undefined} />}
      <CircuitDiagram circuit={circuit} levels={levels} stage={stage} previousStage={evaluation?.stages[index - 1]}
        clock={mode === 'lab' && circuitId === 'flipFlop' ? lab.storage.clock : undefined}
        batch={`${source ?? mode}-${index}-${mode === 'lab' ? revision : 0}`}
        settings={flowSettings} bit={bit} onInspect={onInspect} />

      <dl className="explorer-values circuit-readout">
        {Object.entries(circuit.inputs).map(([port, width]) => (
          <div key={port}><dt>Entrada {port}</dt><dd>{binaryValue(stage?.signals[port], width, bit)}</dd></div>
        ))}
        {Object.entries(circuit.outputs).map(([port, { width, source }]) => (
          <div key={port}><dt>Salida {port}</dt><dd>{binaryValue(stage?.signals[sourceKey(source)], width, bit)}</dd></div>
        ))}
        {circuit.nodes.map((node) => node.kind !== 'circuit' && (
          <div key={node.id}><dt>{node.id} · {node.kind}</dt>
            <dd>{binaryValue(stage?.signals[sourceKey({ node: node.id, port: 'out' })], node.width, bit)}</dd></div>
        ))}
      </dl>
      {mode === 'execution' && observation && index === lastStage && (
        <p className={matches ? 'circuit-match' : 'circuit-mismatch'} role="status">
          Motor: Sum = {observation.outputs.Sum}, Cout = {observation.outputs.Cout}. {matches ? 'Coincide con el circuito.' : 'Hay una discrepancia.'}
        </p>
      )}
      <p className="circuit-context">{explanation} Las etapas lógicas muestran dependencias del circuito. El avance de la CPU es independiente.</p>
    </div>
  );
}
