import type { SimulatorFrame } from './simulatorView';

export function observeFullAdder(frame: SimulatorFrame) {
  const decoded = frame.current.find(({ decoded }) => decoded)?.decoded;
  if (decoded?.mnemonic !== 'ADD' && decoded?.mnemonic !== 'ADDI') return null;
  const trace = frame.current.find(({ alu }) => alu);
  if (!trace?.alu) return null;
  const { a, b, result } = trace.alu;
  return {
    id: `${trace.after.session}-${trace.after.sequence}`,
    mnemonic: decoded.mnemonic,
    address: trace.address,
    sequence: trace.after.sequence,
    inputs: { A: a & 1, B: b & 1, Cin: 0 },
    outputs: {
      Sum: result & 1,
      // El bit 1 del resultado es A1 XOR B1 XOR acarreo del bit 0.
      Cout: ((a ^ b ^ result) >>> 1) & 1,
    },
  };
}
