import { useId, type KeyboardEvent } from 'react';
import { inputWidths, sourceKey, type Circuit, type CircuitNode, type CircuitStage } from '../../core/edu32/circuit';
import FlowLayer, { type FlowRoute, type FlowSettings } from './FlowLayer';

export const primitiveNames = {
  AND: 'Puerta AND', OR: 'Puerta OR', NOT: 'Puerta NOT', XOR: 'Puerta XOR',
  NAND: 'Puerta NAND', NOR: 'Puerta NOR', MUX: 'Multiplexor', DFF: 'Flip-flop D',
  circuit: 'Subcircuito',
};

export function binaryValue(value: number | undefined, width: number, bit: number | null = null) {
  if (value === undefined) return '—';
  if (bit !== null && width > 1) return bit < width ? String((value >>> bit) & 1) : '—';
  return value.toString(2).padStart(width, '0');
}

function terminalValue(value: number | undefined, width: number, bit: number | null) {
  return width > 8 && bit === null && value !== undefined
    ? `0x${value.toString(16).toUpperCase()} · ${width} b`
    : binaryValue(value, width, bit);
}

interface Pin {
  readonly x: number;
  readonly y: number;
  readonly label: string;
  readonly width: number;
}

const NODE_WIDTH = 100;
const PIN_GAP = 19;

function pins(ports: Readonly<Record<string, number>>, x: number, y: number): Pin[] {
  const entries = Object.entries(ports);
  return entries.map(([label, width], index) => ({
    x, y: y + (index - (entries.length - 1) / 2) * PIN_GAP, label, width,
  }));
}

function columnFor(node: CircuitNode, levels: readonly (readonly string[])[]) {
  const index = levels.findIndex((ids) => ids.some((id) => id === node.id || id.startsWith(node.id + '/')));
  return Math.max(0, index - 1);
}

function positionNodes(circuit: Circuit, levels: readonly (readonly string[])[], firstColumn: number) {
  const columns = new Map<number, number>();
  const nodes = circuit.nodes.map((node) => {
    const column = columnFor(node, levels);
    const row = columns.get(column) ?? 0;
    columns.set(column, row + 1);
    const x = firstColumn + column * 191;
    const y = 58 + row * 98;
    const outputs = node.kind === 'circuit'
      ? Object.fromEntries(Object.entries(node.circuit.outputs).map(([id, { width }]) => [id, width]))
      : { out: node.width };
    return { node, x, y, inputs: pins(inputWidths(node), x, y), outputs: pins(outputs, x + NODE_WIDTH, y) };
  });
  return { nodes, columns };
}

function Symbol({ kind, x, y }: { kind: CircuitNode['kind']; x: number; y: number }) {
  switch (kind) {
    case 'AND':
    case 'NAND':
      return <path d={`M${x} ${y - 11} h13 a11 11 0 0 1 0 22 H${x} Z`} />;
    case 'OR':
    case 'NOR':
    case 'XOR':
      return <path d={`M${x} ${y - 11} Q${x + 16} ${y - 12} ${x + 25} ${y} Q${x + 16} ${y + 12} ${x} ${y + 11} Q${x + 9} ${y} ${x} ${y - 11} Z${kind === 'XOR' ? ` M${x - 4} ${y - 11} q9 11 0 22` : ''}`} />;
    case 'NOT':
      return <path d={`M${x} ${y - 11} v22 l22 -11 Z`} />;
    case 'MUX':
      return <path d={`M${x} ${y - 12} v24 l24 -5 v-14 Z`} />;
    case 'DFF':
      return <path d={`M${x} ${y - 11} h24 v22 h-24 Z m8 22 l4 -5 l4 5`} />;
    case 'circuit':
      return <path d={`M${x} ${y - 8} h24 v16 h-24 Z m4 -4 h16 v16`} />;
  }
}

interface CircuitDiagramProps {
  readonly circuit: Circuit;
  readonly levels: readonly (readonly string[])[];
  readonly stage?: CircuitStage;
  readonly previousStage?: CircuitStage;
  readonly clock?: boolean;
  readonly batch: string;
  readonly settings: FlowSettings;
  readonly bit: number | null;
  readonly onInspect: (node: CircuitNode) => void;
}

export default function CircuitDiagram({ circuit, levels, stage, previousStage, clock, batch, settings, bit, onInspect }: CircuitDiagramProps) {
  const marker = useId();
  const inputPorts = Object.entries(circuit.inputs);
  const outputPorts = Object.entries(circuit.outputs);
  const left = Math.max(88, ...inputPorts.map(([id, width]) => (id.length + (width > 8 ? 18 : width) + 2) * 7));
  const right = Math.max(104, ...outputPorts.map(([id, { width }]) => (id.length + (width > 8 ? 18 : width) + 2) * 7));
  const { nodes, columns } = positionNodes(circuit, levels, left + 86);
  const farColumn = Math.max(0, ...columns.keys());
  const outputX = left + 272 + farColumn * 191;
  const inputs: Pin[] = inputPorts.map(([label, width], index) => ({ label, width, x: left, y: 36 + index * 38 }));
  const outputs = outputPorts.map(([label, output], index) => ({
    ...output, label, x: outputX, y: 36 + index * 38,
  }));
  const addresses = new Map<string, Pin>(inputs.map((pin) => [pin.label, pin]));
  for (const { node, outputs: ports } of nodes) {
    for (const port of ports) addresses.set(sourceKey({ node: node.id, port: port.label }), port);
  }
  const height = Math.max(151, 100 + (Math.max(1, ...columns.values()) - 1) * 98, 45 + Math.max(inputs.length, outputs.length) * 38);
  const connections = [
    ...nodes.flatMap(({ node, inputs: ports }) => ports.map((target) => ({
      source: sourceKey(node.inputs[target.label]), target, id: `${node.id}/${target.label}`,
    }))),
    ...outputs.map((target) => ({ source: sourceKey(target.source), target, id: `salida/${target.label}` })),
  ];
  const tracks = new Map<string, number>();
  const sourcesPerColumn = new Map<number, number>();
  for (const [source, { x }] of addresses) {
    const track = sourcesPerColumn.get(x) ?? 0;
    tracks.set(source, track);
    sourcesPerColumn.set(x, track + 1);
  }
  const around = new Map<string, number>();
  for (const { source, target } of connections) {
    const from = addresses.get(source);
    if (from && (target.x <= from.x || target.x - from.x > 135) && !around.has(source)) {
      around.set(source, height + 7 + around.size * 9);
    }
  }
  const clockY = height + around.size * 9 + 1;
  const viewHeight = clockY + (clock !== undefined ? 22 : 7);
  const flowRoutes: FlowRoute[] = [];

  function connect(source: string, target: Pin, id: string) {
    const from = addresses.get(source);
    if (!from) return null;
    const offset = ((tracks.get(source) ?? 0) + 1) / ((sourcesPerColumn.get(from.x) ?? 1) + 1);
    const midpoint = from.x + (target.x - from.x) * (0.25 + offset * 0.5);
    const detour = around.get(source);
    const line = detour !== undefined && (target.x <= from.x || target.x - from.x > 135)
      ? `M${from.x} ${from.y} H${from.x + 13 + offset * 17} V${detour} H${target.x - 13 - offset * 17} V${target.y} H${target.x - 4}`
      : `M${from.x} ${from.y} H${midpoint} V${target.y} H${target.x - 4}`;
    const value = stage?.signals[source];
    if (value !== undefined) flowRoutes.push({
      id, path: line, kind: target.label === 'select' ? 'control' : 'data',
      value: binaryValue(value, from.width),
      settled: previousStage?.signals[source] !== undefined,
    });
    return (
      <g key={id}>
        <path d={line} className="circuit-wire-clearance" />
        <path d={line} markerEnd={value === undefined ? `url(#${marker})` : undefined}
          className="circuit-wire"
          data-source={source} data-destination={id} data-width={from.width} data-value={value}>
          <title>{source} → {id} · {binaryValue(value, from.width, bit)}</title>
        </path>
      </g>
    );
  }

  const wires = connections.map(({ source, target, id }) => connect(source, target, id));
  const clockWires = clock === undefined ? [] : nodes.filter(({ node }) => node.kind === 'DFF').map(({ node, x, y }) => {
    const center = x + NODE_WIDTH / 2;
    const path = `M${left} ${clockY} H${center} V${y + 33}`;
    flowRoutes.push({ id: `${node.id}/CLK`, path, kind: 'clock', value: String(Number(clock)) });
    return <path key={node.id} d={path} className="circuit-wire bus-clock" />;
  });

  function keyInspect(event: KeyboardEvent<SVGGElement>, node: CircuitNode) {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    onInspect(node);
  }

  return (
    <div className="circuit-scroll">
      <svg className="circuit-svg" style={{ minWidth: Math.min(outputX + right, 760) }}
        viewBox={`0 0 ${outputX + right} ${viewHeight}`} aria-label="Esquema interactivo del circuito">
        <defs>
          <marker id={marker} markerWidth="5" markerHeight="5" refX="4" refY="2.5" orient="auto">
            <path d="M0 0 L5 2.5 L0 5 Z" fill="context-stroke" />
          </marker>
        </defs>
        {wires}
        {clockWires}
        {clock !== undefined && <text x={left - 9} y={clockY + 4} textAnchor="end" className="circuit-clock-label">CLK {Number(clock)}</text>}
        <FlowLayer key={batch} routes={flowRoutes} settings={settings} />
        {inputs.map(({ label, width, x, y }) => (
          <g key={label} className="circuit-terminal">
            <circle cx={x} cy={y} r="4" /><text x={x - 9} y={y + 4} textAnchor="end">{label} {terminalValue(stage?.signals[label], width, bit)}</text>
          </g>
        ))}
        {outputs.map(({ label, width, source, x, y }) => (
          <g key={label} className="circuit-terminal">
            <circle cx={x} cy={y} r="4" /><text x={x + 9} y={y + 4}>{label} {terminalValue(stage?.signals[sourceKey(source)], width, bit)}</text>
          </g>
        ))}
        {nodes.map(({ node, x, y, inputs: inPins, outputs: outPins }) => {
          const boxHeight = Math.max(65, Math.max(inPins.length, outPins.length) * PIN_GAP + 18);
          return (
            <g key={node.id} role="button" tabIndex={0} aria-label={`${primitiveNames[node.kind]} ${node.id}`}
              onClick={() => onInspect(node)} onKeyDown={(event) => keyInspect(event, node)}
              className="circuit-node" data-node={node.id} data-stage-active={stage?.nodes.some((id) => id === node.id || id.startsWith(node.id + '/'))}>
              <rect x={x} y={y - boxHeight / 2} width={NODE_WIDTH} height={boxHeight} rx="3" />
              <text x={x + NODE_WIDTH / 2} y={y - boxHeight / 2 + 13} textAnchor="middle">{node.id}</text>
              <g className="circuit-symbol"><Symbol kind={node.kind} x={x + 38} y={y + 3} />
                {['NOT', 'NAND', 'NOR'].includes(node.kind) && <circle cx={x + 65} cy={y + 3} r="2.5" />}
              </g>
              {inPins.map((pin) => <circle key={pin.label} className="circuit-pin" cx={pin.x} cy={pin.y} r="3"><title>{pin.label} · {pin.width} bit(s)</title></circle>)}
              {outPins.map((pin) => <circle key={pin.label} className="circuit-pin" cx={pin.x} cy={pin.y} r="3"><title>{pin.label} · {binaryValue(stage?.signals[sourceKey({ node: node.id, port: pin.label })], pin.width, bit)}</title></circle>)}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
