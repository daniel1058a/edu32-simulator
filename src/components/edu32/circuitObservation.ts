import type { SimulatorFrame } from './simulatorView';
import { aluOperations, type AluOperation } from '../../core/edu32/aluCircuit';
import type { CpuFlags } from '../../core/edu32/cpu';

const supported = new Set<string>(aluOperations);

export function observeAlu(frame: SimulatorFrame) {
  const decoded = frame.current.find(({ decoded }) => decoded)?.decoded;
  if (!decoded || !supported.has(decoded.mnemonic)) return null;
  const operation = decoded.mnemonic as AluOperation;
  const trace = frame.current.find(({ alu }) => alu);
  const writeback = frame.current.find(({ micro }) => micro === 'W1');
  const observed = trace?.alu;
  const fault = frame.last?.after.fault?.code;
  const common = {
    operation,
    committed: writeback?.after.flags,
  };
  if (trace && observed) return {
    ...common, id: `${trace.after.session}-${trace.after.sequence}`, sequence: trace.after.sequence,
    a: observed.a, b: observed.b, before: trace.before.flags,
    expected: { result: observed.result, flags: observed.flags } as { result: number; flags: CpuFlags } | { fault: 'DIV_BY_ZERO' },
  };
  if (fault === 'DIV_BY_ZERO' && frame.last && (operation === 'DIV' || operation === 'MOD')) {
    const reads = frame.current.find(({ regReads }) => regReads)?.regReads;
    const a = reads?.find(({ port }) => port === 'A')?.value;
    const b = reads?.find(({ port }) => port === 'B')?.value;
    if (a !== undefined && b !== undefined) return {
      ...common, id: `${frame.session}-${frame.sequence}`, sequence: frame.sequence,
      a, b, before: frame.last.before.flags, expected: { fault } as const,
    };
  }
  return null;
}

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
