import { compileCircuit, type Circuit, type SignalSource } from './circuit';

const input = (port: string): SignalSource => ({ port });
const output = (node: string): SignalSource => ({ node, port: 'out' });

export const fullAdder: Circuit = {
  inputs: { A: 1, B: 1, Cin: 1 },
  nodes: [
    { id: 'xorAB', kind: 'XOR', width: 1, inputs: { a: input('A'), b: input('B') } },
    { id: 'andAB', kind: 'AND', width: 1, inputs: { a: input('A'), b: input('B') } },
    { id: 'sum', kind: 'XOR', width: 1, inputs: { a: output('xorAB'), b: input('Cin') } },
    { id: 'andCin', kind: 'AND', width: 1, inputs: { a: output('xorAB'), b: input('Cin') } },
    { id: 'carry', kind: 'OR', width: 1, inputs: { a: output('andAB'), b: output('andCin') } },
  ],
  outputs: { Sum: { width: 1, source: output('sum') }, Cout: { width: 1, source: output('carry') } },
};

export const dFlipFlop: Circuit = {
  inputs: { D: 1 },
  nodes: [{ id: 'registro', kind: 'DFF', width: 1, inputs: { d: input('D') } }],
  outputs: { Q: { width: 1, source: output('registro') } },
};

export const fullAdderEvaluator = compileCircuit(fullAdder);
export const dFlipFlopEvaluator = compileCircuit(dFlipFlop);
