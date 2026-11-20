import { CPU, type MicroTrace, type StepTrace } from '../../core/edu32/cpu';

export type SimulatorFrame = ReturnType<typeof captureFrame>;

export function captureFrame(
  cpu: CPU,
  last: MicroTrace | null = null,
  current: readonly MicroTrace[] = [],
) {
  return {
    pc: cpu.pc,
    sp: cpu.sp,
    ir: cpu.ir,
    mar: cpu.mar,
    mdr: cpu.mdr,
    flags: cpu.flags,
    registers: cpu.registers,
    status: cpu.status,
    fault: cpu.fault,
    instructions: cpu.instructionCount,
    phase: cpu.phase,
    last,
    current,
  };
}

export function advanceFrame(cpu: CPU, previous: SimulatorFrame): SimulatorFrame {
  const trace = cpu.stepMicro();
  const current = trace.micro === 'F1' ? [trace] : [...previous.current, trace];
  return captureFrame(cpu, trace, current);
}

export function instructionDetails(frame: SimulatorFrame) {
  const details: Pick<StepTrace, 'decoded' | 'control' | 'regReads' | 'alu' | 'regWrites'> = {};
  for (const trace of frame.current) {
    if (trace.decoded) details.decoded = trace.decoded;
    if (trace.control) details.control = trace.control;
    if (trace.regReads) details.regReads = trace.regReads;
    if (trace.alu) details.alu = trace.alu;
    if (trace.regWrites) details.regWrites = trace.regWrites;
  }
  return details;
}

export function hex(value: number, digits = 8) {
  return `0x${(value >>> 0).toString(16).toUpperCase().padStart(digits, '0')}`;
}
