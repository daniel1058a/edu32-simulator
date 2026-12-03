import { useMemo, useState } from 'react';
import { acceptsAluWord, aluGateCircuit, aluLanes, aluOperandWidths, aluOperations, evaluateAlu, type AluCell, type AluEvaluation, type AluOperation } from '../../core/edu32/aluCircuit';
import { compileCircuit, type Circuit } from '../../core/edu32/circuit';
import type { CpuFlags } from '../../core/edu32/cpu';
import { FLAG_ORDER, instructionByMnemonic } from '../../core/edu32/isa';
import { fullAdder, fullAdderEvaluator } from '../../core/edu32/referenceCircuits';
import CircuitDiagram from './CircuitDiagram';
import { GateDetails } from './CircuitExplorer';
import { observeAlu } from './circuitObservation';
import type { FlowSettings } from './FlowLayer';
import { hex, type SimulatorFrame } from './simulatorView';

const INITIAL_FLAGS: CpuFlags = { Z: false, N: false, C: false, V: false };
const bitValue = (word: number, bit: number) => (word >>> bit) & 1;
const cells = ['AND', 'OR', 'XOR', 'NOT', 'MUX'] as const;
const gateModels = Object.fromEntries(cells.map((kind) => {
  const circuit = aluGateCircuit(kind, 1);
  return [kind, { circuit, evaluator: compileCircuit(circuit) }];
}));
const wire: Circuit = {
  inputs: { Entrada: 1 },
  outputs: { Salida: { width: 1, source: { port: 'Entrada' } } },
  nodes: [],
};
const wireEvaluator = compileCircuit(wire);

const guidance: Record<typeof aluLanes[number], string> = {
  'Suma / resta': 'Cada sumador recibe el acarreo del bit anterior. La resta invierte B y comienza con Cin = 1. C = 1 indica que no hubo préstamo.',
  Lógica: 'Las 32 puertas calculan su bit en paralelo. Z y N se actualizan a partir del resultado. C y V conservan su valor.',
  Desplazamiento: 'Cinco niveles de multiplexores seleccionan desplazamientos de 1, 2, 4, 8 y 16 posiciones. SAR replica el bit de signo.',
  Producto: 'Se forma una fila por cada bit de B y se suma a la palabra parcial. Las etapas muestran los 32 bits bajos.',
  División: 'Se opera con magnitudes. Cada resta intenta producir un bit del cociente. Al final se aplica el signo al cociente o al resto.',
  Transferencia: 'MOV conecta A directamente. LUI conecta el inmediato B a los bits 31–14 y deja en cero los 14 bits bajos.',
};

function parseLabWord(text: string, operation: AluOperation, port: 'a' | 'b') {
  if (aluOperandWidths(operation)[port] === null) return 0;
  const token = text.trim();
  if (!/^(?:-?\d+|0x[\da-f]+|0b[01]+)$/i.test(token)) return null;
  const value = Number(token);
  if (value < -0x80000000 || value > 0xffffffff || !Number.isInteger(value)) return null;
  return acceptsAluWord(operation, port, value >>> 0) ? value >>> 0 : null;
}

function cellValues(cell: AluCell, bit: number): {
  circuit: Circuit; evaluator: ReturnType<typeof compileCircuit>; inputs: Record<string, number>;
} {
  if (cell.kind === 'adder') {
    return { circuit: fullAdder, evaluator: fullAdderEvaluator, inputs: { A: bitValue(cell.a, bit), B: bitValue(cell.b, bit), Cin: cell.carries[bit] } };
  }
  if (cell.kind === 'wire') return { circuit: wire, evaluator: wireEvaluator, inputs: { Entrada: bitValue(cell.value, bit) } };
  const model = gateModels[cell.kind === 'mux' ? 'MUX' : cell.gate];
  return {
    ...model, inputs: {
      A: bitValue(cell.a, bit), B: bitValue(cell.b, bit), ...(cell.kind === 'mux' && { Sel: cell.select }),
    },
  };
}

function BitCircuit({ cell, bit, gate, onInspect, flowSettings }: {
  cell: AluCell; bit: number; gate?: string; onInspect: (id: string) => void; flowSettings: FlowSettings;
}) {
  const { circuit, evaluator, inputs } = cellValues(cell, bit);
  const { stages, outputs } = evaluator.evaluate(inputs);
  const [step, setStep] = useState(stages.length - 1);
  const inspected = circuit.nodes.find(({ id }) => id === gate);
  return (
    <section aria-label={`Circuito del bit ${bit}`} className="alu-bit-circuit">
      <h3>Circuito del bit {bit}</h3>
      <div className="circuit-tools">
        <label>Etapa de puertas <select value={step} onChange={(event) => setStep(Number(event.currentTarget.value))}>
          {stages.map((_, index) => <option key={index} value={index}>{index} de {stages.length - 1}</option>)}
        </select></label>
        {cell.kind === 'adder' && <span>Cin = {inputs.Cin} · Cout = {outputs.Cout}</span>}
      </div>
      {inspected && <GateDetails node={inspected} stage={stages[step]} bit={null} clock={undefined} />}
      <CircuitDiagram circuit={circuit} levels={evaluator.levels} stage={stages[step]} previousStage={stages[step - 1]}
        batch={String(step)} settings={flowSettings} bit={null} onInspect={({ id }) => onInspect(id)} />
    </section>
  );
}

function FlagReadout({ operation, before, after, committed }: {
  operation: AluOperation; before: CpuFlags; after?: CpuFlags; committed?: CpuFlags;
}) {
  const enabled = instructionByMnemonic(operation)!.flags;
  const criteria = { Z: 'Todos los bits en cero', N: 'Bit 31', C: 'Acarreo que sale del bit 31', V: 'Cin y Cout del bit 31 distintos' };
  return (
    <table className="alu-flag-table">
      <caption>Banderas Z, N, C y V</caption>
      <thead><tr><th scope="col">Bandera</th><th scope="col">Antes</th><th scope="col">Salida del circuito</th>
        <th scope="col">Confirmada en W1</th><th scope="col">Regla</th></tr></thead>
      <tbody>{FLAG_ORDER.map((flag) => (
        <tr key={flag}><th scope="row">{flag}</th><td>{Number(before[flag])}</td>
          <td>{after ? Number(after[flag]) : '—'}</td><td>{committed ? Number(committed[flag]) : '—'}</td>
          <td>{enabled.includes(flag) ? criteria[flag] : 'Se conserva'}</td></tr>
      ))}</tbody>
    </table>
  );
}

function WordBits({ evaluation, index, bit, onChange }: {
  evaluation: AluEvaluation; index: number; bit: number; onChange: (bit: number) => void;
}) {
  const stage = evaluation.stages[index];
  return (
    <div className="alu-word" aria-label="Bits del resultado de la etapa">
      {Array.from({ length: 32 }, (_, offset) => {
        const position = 31 - offset;
        const ready = stage.value !== undefined && position < (stage.computedBits ?? 32);
        return (
          <button className="button" type="button" key={position} aria-label={`Bit ${position}`} aria-pressed={bit === position}
            onClick={() => onChange(position)}>
            <span>{position}</span><strong>{ready ? bitValue(stage.value!, position) : '—'}</strong>
          </button>
        );
      })}
    </div>
  );
}

export default function AluExplorer({ frame, gate, onInspect, flowSettings }: {
  frame: SimulatorFrame; gate?: string; onInspect: (id: string) => void; flowSettings: FlowSettings;
}) {
  const [mode, setMode] = useState<'execution' | 'lab'>('execution');
  const [labOp, setLabOp] = useState<AluOperation>('ADD');
  const [aText, setA] = useState('0');
  const [bText, setB] = useState('0');
  const [labFlags, setFlags] = useState(INITIAL_FLAGS);
  const [cursor, setCursor] = useState<{ id: string; index: number }>();
  const [bit, setBit] = useState(0);
  const observation = useMemo(() => observeAlu(frame), [frame]);
  const lab = mode === 'lab';
  const operation = lab ? labOp : observation?.operation;
  const widths = operation ? aluOperandWidths(operation) : null;
  const a = lab ? parseLabWord(aText, labOp, 'a') : observation?.a ?? null;
  const b = lab ? parseLabWord(bText, labOp, 'b') : observation?.b ?? null;
  const before = lab ? labFlags : observation?.before;
  const evaluation = useMemo(() => operation && a !== null && b !== null && before
    ? evaluateAlu(operation, a, b, before)
    : null, [operation, a, b, before]);
  const identity = lab ? `lab-${operation}-${a}-${b}-${Object.values(labFlags).map(Number).join('')}` : observation?.id;
  const index = identity && cursor?.id === identity ? cursor.index : 0;
  const stage = evaluation?.stages[index];
  const outcome = evaluation && 'result' in evaluation ? evaluation : null;
  const expected = !lab ? observation?.expected : undefined;
  const matches = expected && (outcome && 'result' in expected
    ? outcome.result === expected.result && FLAG_ORDER.every((flag) =>
      outcome.flags[flag] === expected.flags[flag] && (!observation?.committed || outcome.flags[flag] === observation.committed[flag]))
    : evaluation && 'fault' in evaluation && 'fault' in expected && evaluation.fault === expected.fault);
  const ready = stage?.cell && bit < (stage.computedBits ?? 32);
  const spec = operation && instructionByMnemonic(operation);

  function selectStage(next: number) {
    if (identity) setCursor({ id: identity, index: next });
  }

  return (
    <div className="circuit-view alu-explorer">
      <div className="circuit-tools">
        <label>Modalidad <select value={mode} onChange={(event) => {
          setMode(event.currentTarget.value === 'lab' ? 'lab' : 'execution');
          setCursor(undefined);
        }}>
          <option value="execution">Ejecución · solo lectura</option><option value="lab">Laboratorio</option>
        </select></label>
        {lab && (
          <>
            <label>Operación <select value={labOp} onChange={(event) => setLabOp(event.currentTarget.value as AluOperation)}>
              {aluOperations.map((op) => <option key={op}>{op}</option>)}
            </select></label>
            {widths?.a && <label>Operando A <input value={aText} aria-invalid={a === null} onChange={(event) => setA(event.currentTarget.value)} /></label>}
            {widths?.b && <label>Operando B <input value={bText} aria-invalid={b === null} onChange={(event) => setB(event.currentTarget.value)} /></label>}
            <button type="button" className="button" onClick={() => {
              setA('0'); setB('0'); setLabOp('ADD'); setFlags(INITIAL_FLAGS); setCursor(undefined); setBit(0);
            }}>Reiniciar laboratorio</button>
          </>
        )}
      </div>
      {lab && (
        <fieldset className="alu-flags-input">
          <legend>Banderas de entrada</legend>
          {FLAG_ORDER.map((flag) => <label key={flag}>
            <input type="checkbox" checked={labFlags[flag]} onChange={(event) => setFlags({ ...labFlags, [flag]: event.currentTarget.checked })} /> {flag}
          </label>)}
        </fieldset>
      )}
      {lab && !evaluation && <p className="circuit-mismatch" role="status">Introduce un entero decimal, hexadecimal (0x) o binario (0b) que quepa en el operando de la ISA.</p>}
      {!lab && !observation && <p>Avanza hasta E1 de una instrucción que use la ALU o selecciona Laboratorio.</p>}
      {operation && evaluation && before && (
        <>
          <p className="circuit-context"><strong>{operation}</strong> · {spec && spec.description} {observation && !lab && `· Micropaso ${observation.sequence}`}</p>
          <dl className="explorer-values">
            <div><dt>Operando A</dt><dd>{widths?.a && a !== null ? hex(a) : 'Sin uso'}</dd></div>
            <div><dt>Operando B</dt><dd>{widths?.b && b !== null ? hex(b) : 'Sin uso'}</dd></div>
            <div><dt>Resultado del modelo</dt><dd>{outcome ? hex(outcome.result) : 'División por cero'}</dd></div>
            {expected && <div><dt>Motor</dt><dd>{'result' in expected ? hex(expected.result) : 'División por cero'}</dd></div>}
          </dl>
          {expected && <p role="status" className={matches ? 'circuit-match' : 'circuit-mismatch'}>
            {matches ? 'Coincide con la CPU.' : 'El circuito difiere de la traza de la CPU.'}
          </p>}
          {outcome && <div className="alu-selector" aria-label="Selector de resultado">
            <strong>Selector de resultado</strong>
            <ul>{aluLanes.map((lane) => <li key={lane} aria-current={lane === outcome.lane ? 'true' : undefined}>
              {lane}{lane === outcome.lane && ` · ${hex(outcome.result)}`}
            </li>)}</ul>
          </div>}
          <div className="circuit-tools" aria-label="Propagación de la ALU">
            <button type="button" className="button" disabled={index === 0} onClick={() => selectStage(index - 1)}>Etapa anterior</button>
            <button type="button" className="button" disabled={index === evaluation.stages.length - 1} onClick={() => selectStage(index + 1)}>Siguiente etapa</button>
            <button type="button" className="button" disabled={index === evaluation.stages.length - 1}
              onClick={() => selectStage(evaluation.stages.length - 1)}>Evaluar completo</button>
            <label>Etapa de ALU <select value={index} onChange={(event) => selectStage(Number(event.currentTarget.value))}>
              {evaluation.stages.map(({ title }, at) => <option key={at} value={at}>{at} · {title}</option>)}
            </select></label>
          </div>
          {stage?.auxiliary && <p>{stage.auxiliary.label} <code>{hex(stage.auxiliary.value)}</code></p>}
          <WordBits evaluation={evaluation} index={index} bit={bit} onChange={(position) => {
            setBit(position);
            const propagation = evaluation.stages.findIndex(({ computedBits }) => computedBits === position + 1);
            if (propagation >= 0) selectStage(propagation);
            else if (!stage?.cell) {
              const firstCell = evaluation.stages.findIndex(({ cell }) => cell !== undefined);
              if (firstCell >= 0) selectStage(firstCell);
            }
          }} />
          {ready && stage.cell && <BitCircuit key={`${identity}-${index}-${bit}`} cell={stage.cell} bit={bit}
            gate={gate} onInspect={onInspect} flowSettings={flowSettings} />}
          {outcome && <FlagReadout operation={operation} before={before} after={outcome.flags} committed={lab ? undefined : observation?.committed} />}
          {outcome && <p className="circuit-context">{guidance[outcome.lane]}</p>}
        </>
      )}
    </div>
  );
}
