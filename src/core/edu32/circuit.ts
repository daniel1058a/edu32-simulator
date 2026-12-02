export type Primitive = 'AND' | 'OR' | 'NOT' | 'XOR' | 'NAND' | 'NOR' | 'MUX' | 'DFF';

export interface SignalSource {
  readonly node?: string;
  readonly port: string;
}

interface NodeBase {
  readonly id: string;
  readonly inputs: Readonly<Record<string, SignalSource>>;
}

export interface PrimitiveNode extends NodeBase {
  readonly kind: Primitive;
  readonly width: number;
  readonly initial?: number;
}

export interface SubcircuitNode extends NodeBase {
  readonly kind: 'circuit';
  readonly circuit: Circuit;
}

export type CircuitNode = PrimitiveNode | SubcircuitNode;

export interface Circuit {
  readonly inputs: Readonly<Record<string, number>>;
  readonly outputs: Readonly<Record<string, { width: number; source: SignalSource }>>;
  readonly nodes: readonly CircuitNode[];
}

export interface CircuitStorage {
  readonly clock: boolean;
  readonly values: Readonly<Record<string, number>>;
}

export interface CircuitStage {
  readonly nodes: readonly string[];
  readonly signals: Readonly<Record<string, number>>;
}

export interface CircuitEvaluation {
  readonly stages: readonly CircuitStage[];
  readonly outputs: Readonly<Record<string, number>>;
  readonly storage: CircuitStorage;
}

export function inputWidths(node: CircuitNode): Readonly<Record<string, number>> {
  switch (node.kind) {
    case 'circuit': return node.circuit.inputs;
    case 'NOT': return { a: node.width };
    case 'DFF': return { d: node.width };
    case 'MUX': return { a: node.width, b: node.width, select: 1 };
    default: return { a: node.width, b: node.width };
  }
}

export function sourceKey({ node, port }: SignalSource): string {
  return node === undefined ? port : `${node}/${port}`;
}

type LogicGate = Exclude<Primitive, 'DFF'>;
const operations: Record<LogicGate, (pins: Readonly<Record<string, number>>) => number> = {
  AND: ({ a, b }) => a & b,
  OR: ({ a, b }) => a | b,
  NOT: ({ a }) => ~a,
  XOR: ({ a, b }) => a ^ b,
  NAND: ({ a, b }) => ~(a & b),
  NOR: ({ a, b }) => ~(a | b),
  MUX: ({ a, b, select }) => select === 0 ? a : b,
};

function validateWidth(width: number, id: string) {
  if (!Number.isInteger(width) || width < 1 || width > 32) {
    throw new Error(`Ancho inválido en ${id}: ${width} bits.`);
  }
}

function validateValue(value: number, width: number, id: string) {
  if (!Number.isInteger(value) || value < 0 || value >= 2 ** width) {
    throw new Error(`Valor inválido para ${id} (${width} bits).`);
  }
}

function validateId(id: string) {
  if (!/^[a-zA-Z_][\w-]*$/.test(id)) throw new Error(`Identificador inválido: ${id}.`);
}

interface FlatNode {
  readonly id: string;
  readonly node: PrimitiveNode;
  readonly inputs: Readonly<Record<string, string>>;
}

interface Alias {
  readonly source: string;
  readonly width: number;
}

function flatten(circuit: Circuit) {
  const nodes: FlatNode[] = [];
  const widths = new Map<string, number>();
  const aliases = new Map<string, Alias>();
  const active = new Set<Circuit>();

  function expand(definition: Circuit, scope: string, bindings: Readonly<Record<string, string>>) {
    if (active.has(definition)) throw new Error('La jerarquía de subcircuitos es recursiva.');
    active.add(definition);

    for (const [id, width] of Object.entries(definition.inputs)) {
      validateId(id);
      validateWidth(width, scope + id);
      if (scope) aliases.set(scope + '$' + id, { width, source: bindings[id] });
      else widths.set(id, width);
    }

    function reference(source: SignalSource) {
      validateId(source.port);
      if (source.node !== undefined) validateId(source.node);
      const prefix = scope && source.node === undefined ? scope + '$' : scope;
      return prefix + sourceKey(source);
    }

    const nodeIds = new Set<string>();
    for (const node of definition.nodes) {
      validateId(node.id);
      const id = scope + node.id;
      if (nodeIds.has(node.id) || Object.hasOwn(definition.inputs, node.id)) {
        throw new Error(`Identificador duplicado: ${id}.`);
      }
      nodeIds.add(node.id);
      const ports = inputWidths(node);
      for (const port of Object.keys(node.inputs)) {
        if (!Object.hasOwn(ports, port)) throw new Error(`Puerto de entrada desconocido: ${id}/${port}.`);
      }
      const inputs = Object.fromEntries(Object.keys(ports).map((port) => {
        if (!Object.hasOwn(node.inputs, port)) throw new Error(`Entrada sin conexión: ${id}/${port}.`);
        const source = node.inputs[port];
        return [port, reference(source)];
      }));
      if (node.kind === 'circuit') {
        expand(node.circuit, id + '/', inputs);
      } else {
        validateWidth(node.width, id);
        if (node.kind === 'DFF') validateValue(node.initial ?? 0, node.width, id);
        widths.set(id + '/out', node.width);
        nodes.push({ id, node, inputs });
      }
    }

    for (const [port, { width, source }] of Object.entries(definition.outputs)) {
      validateId(port);
      validateWidth(width, scope + port);
      const key = scope ? scope + port : '@' + port;
      aliases.set(key, { width, source: reference(source) });
    }
    active.delete(definition);
  }

  expand(circuit, '', {});
  return { nodes, widths, aliases };
}

export function compileCircuit(circuit: Circuit) {
  const { nodes, widths, aliases } = flatten(circuit);
  const resolved = new Map<string, string>();
  const visiting = new Set<string>();

  function resolve(key: string): string {
    if (widths.has(key)) return key;
    const cached = resolved.get(key);
    if (cached !== undefined) return cached;
    if (visiting.has(key)) throw new Error(`Ciclo combinacional en ${key}.`);
    const alias = aliases.get(key);
    if (!alias) throw new Error(`Origen de señal desconocido: ${key}.`);
    visiting.add(key);
    const source = resolve(alias.source);
    visiting.delete(key);
    if (alias.width !== widths.get(source)) throw new Error(`Ancho incompatible en ${key}.`);
    resolved.set(key, source);
    return source;
  }

  for (const id of aliases.keys()) resolve(id);
  const wired = nodes.map(({ id, node, inputs }) => {
    const ports = inputWidths(node);
    const wires = Object.fromEntries(Object.entries(inputs).map(([port, key]) => {
      const source = resolve(key);
      if (ports[port] !== widths.get(source)) throw new Error(`Ancho incompatible en ${id}/${port}.`);
      return [port, source];
    }));
    return { id, node, inputs: wires };
  });

  const storageNodes = wired.filter(({ node }) => node.kind === 'DFF');
  const available = new Set([...Object.keys(circuit.inputs), ...storageNodes.map(({ id }) => id + '/out')]);
  let pending = wired.filter(({ node }) => node.kind !== 'DFF');
  const layers: FlatNode[][] = [];
  while (pending.length > 0) {
    const next = pending.filter(({ inputs }) => Object.values(inputs).every((key) => available.has(key)));
    if (next.length === 0) {
      throw new Error(`Ciclo combinacional: ${pending.map(({ id }) => id).join(', ')}.`);
    }
    const ids = new Set(next.map(({ id }) => id));
    for (const id of ids) available.add(id + '/out');
    layers.push(next);
    pending = pending.filter(({ id }) => !ids.has(id));
  }
  const portsIn = Object.entries(circuit.inputs);
  const portsOut = Object.keys(circuit.outputs).map((port) => [port, resolve('@' + port)] as const);
  const levels: readonly (readonly string[])[] = [storageNodes, ...layers].map((layer) => layer.map(({ id }) => id));

  function initialStorage(): CircuitStorage {
    return { clock: false, values: Object.fromEntries(storageNodes.map(({ id, node }) => [id, node.initial ?? 0])) };
  }

  function settle(inputs: Readonly<Record<string, number>>, storage: CircuitStorage) {
    const signals = new Map(portsIn.map(([id]) => [id, inputs[id]]));
    for (const { id, node } of storageNodes) {
      const value = storage.values[id];
      validateValue(value, node.width, id);
      signals.set(id + '/out', value);
    }
    function stage(ids: readonly string[]): CircuitStage {
      const values = Object.fromEntries(signals);
      for (const [alias, source] of resolved) {
        const value = signals.get(source);
        if (value !== undefined) values[alias] = value;
      }
      return { nodes: ids, signals: values };
    }
    const stages = [stage(storageNodes.map(({ id }) => id))];
    for (const layer of layers) {
      for (const { id, node, inputs: wires } of layer) {
        if (node.kind === 'DFF') continue;
        const pins = Object.fromEntries(Object.entries(wires).map(([port, key]) => [port, signals.get(key)!]));
        const value = (operations[node.kind](pins) & (2 ** node.width - 1)) >>> 0;
        signals.set(id + '/out', value);
      }
      stages.push(stage(layer.map(({ id }) => id)));
    }
    return { stages, signals };
  }

  function evaluate(
    inputs: Readonly<Record<string, number>>,
    previous: CircuitStorage = initialStorage(),
    clock = previous.clock,
  ): CircuitEvaluation {
    for (const [port, width] of portsIn) validateValue(inputs[port], width, port);
    let settled = settle(inputs, previous);
    let values = previous.values;
    if (clock && !previous.clock && storageNodes.length > 0) {
      // Todas las entradas D se muestrean con el estado anterior al flanco.
      values = Object.fromEntries(storageNodes.map(({ id, inputs: { d } }) => [id, settled.signals.get(d)!]));
      settled = settle(inputs, { clock, values });
    }
    return {
      stages: settled.stages,
      outputs: Object.fromEntries(portsOut.map(([port, key]) => [port, settled.signals.get(key)!])),
      storage: { clock, values },
    };
  }

  return { initialStorage, evaluate, levels };
}
