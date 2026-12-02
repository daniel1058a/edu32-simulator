import { describe, expect, it } from 'vitest';
import { compileCircuit, type Circuit, type PrimitiveNode } from '../circuit';
import { dFlipFlopEvaluator, fullAdder, fullAdderEvaluator } from '../referenceCircuits';

function singleGate(kind: PrimitiveNode['kind'], width: number) {
  const inputs = kind === 'NOT' ? { a: width } : kind === 'MUX' ? { a: width, b: width, select: 1 } : { a: width, b: width };
  const circuit: Circuit = {
    inputs: Object.fromEntries(Object.entries(inputs)),
    nodes: [{ id: 'g', kind, width, inputs: Object.fromEntries(Object.keys(inputs).map((port) => [port, { port }])) }],
    outputs: { out: { width, source: { node: 'g', port: 'out' } } },
  };
  return compileCircuit(circuit);
}

describe('evaluación digital EDU-32', () => {
  it.each([
    ['AND', 0b0010], ['OR', 0b1110], ['XOR', 0b1100], ['NAND', 0b1101], ['NOR', 0b0001],
  ] as const)('evalúa %s bit a bit', (kind, expected) => {
    expect(singleGate(kind, 4).evaluate({ a: 0b1010, b: 0b0110 }).outputs.out).toBe(expected);
  });

  it('enmascara la negación y selecciona una palabra completa', () => {
    expect(singleGate('NOT', 32).evaluate({ a: 0 }).outputs.out).toBe(0xffffffff);
    expect(singleGate('NOT', 4).evaluate({ a: 0b1010 }).outputs.out).toBe(0b0101);
    const mux = singleGate('MUX', 32);
    const inputs = { a: 0, b: 0xffffffff, select: 0 };
    expect(mux.evaluate(inputs).outputs.out).toBe(0);
    expect(mux.evaluate({ ...inputs, select: 1 }).outputs.out).toBe(0xffffffff);
    expect(() => mux.evaluate({ ...inputs, select: 2 })).toThrow('Valor inválido');
  });

  it.each([
    [0, 0, 0, 0, 0], [0, 0, 1, 1, 0], [0, 1, 0, 1, 0], [0, 1, 1, 0, 1],
    [1, 0, 0, 1, 0], [1, 0, 1, 0, 1], [1, 1, 0, 0, 1], [1, 1, 1, 1, 1],
  ])('suma A=%i, B=%i, Cin=%i', (A, B, Cin, Sum, Cout) => {
    expect(fullAdderEvaluator.evaluate({ A, B, Cin }).outputs).toEqual({ Sum, Cout });
  });

  it('expone etapas acumuladas respetando dependencias y resultados futuros ausentes', () => {
    const { stages } = fullAdderEvaluator.evaluate({ A: 1, B: 0, Cin: 1 });
    expect(stages.map(({ nodes }) => nodes)).toEqual([[], ['xorAB', 'andAB'], ['sum', 'andCin'], ['carry']]);
    expect(stages[0].signals).toEqual({ A: 1, B: 0, Cin: 1 });
    expect(stages[1].signals['xorAB/out']).toBe(1);
    expect(stages[1].signals['sum/out']).toBeUndefined();
    expect(stages[2].signals['andCin/out']).toBe(1);
    expect(stages[3].signals['carry/out']).toBe(1);
  });

  it('conecta un subcircuito por sus puertos sin inventar etapas', () => {
    const grouped: Circuit = {
      inputs: fullAdder.inputs,
      nodes: [{ id: 'unidad', kind: 'circuit', circuit: fullAdder, inputs: { A: { port: 'A' }, B: { port: 'B' }, Cin: { port: 'Cin' } } }],
      outputs: { Sum: { width: 1, source: { node: 'unidad', port: 'Sum' } } },
    };
    const evaluation = compileCircuit(grouped).evaluate({ A: 1, B: 1, Cin: 1 });
    expect(evaluation.outputs).toEqual({ Sum: 1 });
    expect(evaluation.stages[2].signals['unidad/Sum']).toBe(1);
    expect(evaluation.stages).toHaveLength(4);
  });

  it('rechaza conexiones ausentes, sobrantes, desconocidas e incompatibles', () => {
    const node: PrimitiveNode = { id: 'g', kind: 'NOT', width: 1, inputs: { a: { port: 'A' } } };
    const circuit: Circuit = { inputs: { A: 1 }, outputs: {}, nodes: [node] };
    expect(() => compileCircuit({ ...circuit, inputs: { A: 2 } })).toThrow('Ancho incompatible');
    expect(() => compileCircuit({ ...circuit, inputs: { A: 0 } })).toThrow('Ancho inválido');
    expect(() => compileCircuit({ ...circuit, nodes: [{ ...node, inputs: {} }] })).toThrow('Entrada sin conexión');
    expect(() => compileCircuit({ ...circuit, nodes: [{ ...node, inputs: { ...node.inputs, extra: { port: 'A' } } }] })).toThrow('Puerto de entrada desconocido');
    expect(() => compileCircuit({ ...circuit, nodes: [{ ...node, inputs: { a: { node: 'inexistente', port: 'out' } } }] })).toThrow('Origen de señal desconocido');
  });

  it('detecta un ciclo combinacional', () => {
    const circuit: Circuit = {
      inputs: {}, outputs: {}, nodes: [
        { id: 'left', kind: 'NOT', width: 1, inputs: { a: { node: 'right', port: 'out' } } },
        { id: 'right', kind: 'NOT', width: 1, inputs: { a: { node: 'left', port: 'out' } } },
      ],
    };
    expect(() => compileCircuit(circuit)).toThrow('Ciclo combinacional');
  });

  it('conserva Q y cambia solo con flanco ascendente', () => {
    const initial = dFlipFlopEvaluator.initialStorage();
    const low = dFlipFlopEvaluator.evaluate({ D: 1 }, initial, false);
    const rising = dFlipFlopEvaluator.evaluate({ D: 1 }, low.storage, true);
    const high = dFlipFlopEvaluator.evaluate({ D: 0 }, rising.storage, true);
    const falling = dFlipFlopEvaluator.evaluate({ D: 0 }, high.storage, false);
    const nextRising = dFlipFlopEvaluator.evaluate({ D: 0 }, falling.storage, true);
    expect([low, rising, high, falling, nextRising].map(({ outputs }) => outputs.Q)).toEqual([0, 1, 1, 1, 0]);
    expect(initial).toEqual({ clock: false, values: { registro: 0 } });
  });

  it('permite realimentación secuencial y muestrea todos los D con el Q anterior', () => {
    const swap = compileCircuit({
      inputs: {}, outputs: {}, nodes: [
        { id: 'first', kind: 'DFF', width: 1, initial: 1, inputs: { d: { node: 'second', port: 'out' } } },
        { id: 'second', kind: 'DFF', width: 1, inputs: { d: { node: 'first', port: 'out' } } },
      ],
    });
    expect(swap.evaluate({}, swap.initialStorage(), true).storage.values).toEqual({ first: 0, second: 1 });
  });
});
