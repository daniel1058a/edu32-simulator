/**
 * EDU-32 — Núcleo de CPU por fases con trazas.
 *
 * Reglas de arquitectura:
 * - TypeScript puro: no importa React ni usa APIs del DOM.
 * - Opcodes, formatos, flags y señales de control se leen de ./isa.
 * - Las excepciones de la ISA se reflejan en `status = FAULT`; nunca se
 *   lanzan excepciones JavaScript por un fallo del programa.
 *
 * Normativa: docs/ISA.md §4, §7, §8 y §9.
 */

import type { Program } from './assembler';
import { observedSignals, type TraceSignal } from './traceSignals';
import {
  CODE_START,
  DATA_START,
  MEM_SIZE,
  SP_INITIAL,
  STACK_BASE,
  STACK_LIMIT,
  WORD_SIZE,
  MAX_CODE_WORDS,
  MAX_DATA_BYTES,
  controlSignalsFor,
  decode,
  instructionFields,
  type ControlSignals,
  type DecodedInstruction,
  type InstructionField,
} from './isa';

/** Fase del ciclo de instrucción. */
export type CpuPhase = 'FETCH' | 'DECODE' | 'EXECUTE' | 'WRITEBACK';

/** Estado global de la CPU. */
export type CpuStatus = 'RUNNING' | 'HALTED' | 'FAULT';

/** Códigos de excepción de la ISA. */
export type CpuFaultCode =
  | 'DIV_BY_ZERO'
  | 'INVALID_OPCODE'
  | 'MISALIGNED_ACCESS'
  | 'MEM_OUT_OF_RANGE'
  | 'STACK_OVERFLOW'
  | 'STACK_UNDERFLOW'
  | 'MAX_STEPS_EXCEEDED';

/** Fallo registrado por la CPU. `pc` es la instrucción culpable. */
export interface CpuFault {
  code: CpuFaultCode;
  pc: number;
}

/** Flags de condición (mismo orden canónico que la ISA: Z, N, C, V). */
export interface CpuFlags {
  Z: boolean;
  N: boolean;
  C: boolean;
  V: boolean;
}

export type TransferPath =
  | 'pc-mar' | 'mar-ram' | 'ram-mdr' | 'mdr-ir' | 'increment-pc'
  | 'ir-decoder' | 'decoder-control' | 'decoder-registers'
  | 'register-a' | 'register-b' | 'immediate-mux' | 'mux-alu'
  | 'control-mux' | 'control-alu' | 'control-ram'
  | 'alu-mar' | 'sp-mar' | 'registers-mdr' | 'pc-mdr' | 'mdr-ram'
  | 'alu-result' | 'alu-writeback' | 'mdr-writeback' | 'writeback-registers'
  | 'flags-control' | 'result-flags' | 'decoder-branch' | 'pc-branch' | 'branch-pc' | 'mdr-pc';

export interface Transfer {
  path: TransferPath;
  value: number | string;
}

type Emit = (path: TransferPath, value: Transfer['value']) => void;

export interface RegisterRead {
  port: 'A' | 'B' | 'D';
  reg: string;
  value: number;
}

/** Traza de una fase del ciclo de instrucción. */
export interface StepTrace {
  phase: 'FETCH' | 'DECODE' | 'EXECUTE' | 'WRITEBACK';
  microOps: string[];
  decoded?: {
    opcode: number;
    mnemonic: string;
    fmt: 'R' | 'I' | 'J';
    rd?: number;
    rs1?: number;
    rs2?: number;
    imm?: number;
    fields: InstructionField[];
  };
  control?: ControlSignals;
  regReads?: RegisterRead[];
  alu?: {
    op: string;
    a: number;
    b: number;
    result: number;
    flags: { Z: boolean; N: boolean; C: boolean; V: boolean };
  };
  regWrites?: { reg: string; old: number; new: number }[];
  memAccess?: { kind: 'R' | 'W'; addr: number; value: number };
}

export interface MicroTrace extends StepTrace {
  micro: string;
  address: number;
  transfers: Transfer[];
  before: CpuSnapshot;
  after: CpuSnapshot;
  signals: readonly TraceSignal[];
}

export interface CpuSnapshot {
  readonly session: number;
  readonly sequence: number;
  readonly phase: CpuPhase;
  readonly status: CpuStatus;
  readonly fault: Readonly<CpuFault> | null;
  readonly instructions: number;
  readonly pc: number;
  readonly sp: number;
  readonly ir: number;
  readonly mar: number;
  readonly mdr: number;
  readonly flags: Readonly<CpuFlags>;
  readonly registers: readonly number[];
}

interface PendingRegWrite {
  index: number;
  oldValue: number;
  newValue: number;
}

type PendingMemory =
  | { kind: 'R'; destination: 'register' | 'pc'; stack: boolean }
  | { kind: 'W'; value: number; source: 'registers-mdr' | 'pc-mdr' };

const REGISTER_COUNT = 16;
const MAX_DEFAULT_STEPS = 100000;
export const MICRO_HISTORY_LIMIT = 512;

function hex(value: number, width = 4): string {
  return (value >>> 0).toString(16).toUpperCase().padStart(width, '0');
}

/** CPU EDU-32 con ejecución fase a fase y trazas didácticas. */
export class CPU {
  private history: { restore: () => void; memory: Map<number, number> }[] = [];
  private recordingMemory: Map<number, number> | null = null;

  get canStepBack(): boolean { return this.history.length > 0; }

  /** Restaura el estado completo previo, incluidas las escrituras a RAM. */
  stepBack(): boolean {
    const entry = this.history.pop();
    if (!entry) return false;
    for (const [address, value] of entry.memory) this.memory[address] = value;
    entry.restore();
    return true;
  }

  private rememberMicro(): void {
    const state = {
      registerFile: this.registerFile.slice(), flagsValue: { ...this.flagsValue },
      pcValue: this.pcValue, spValue: this.spValue, irValue: this.irValue,
      marValue: this.marValue, mdrValue: this.mdrValue, phaseValue: this.phaseValue,
      statusValue: this.statusValue, faultValue: this.faultValue,
      instructionCountValue: this.instructionCountValue, session: this.session,
      sequence: this.sequence, microIndex: this.microIndex, instructionPc: this.instructionPc,
      decoded: this.decoded, control: this.control,
      pendingRegWrite: this.pendingRegWrite, pendingPc: this.pendingPc,
      pendingFlags: this.pendingFlags, haltRequested: this.haltRequested,
      operands: { ...this.operands }, pendingMemory: this.pendingMemory,
      memoryDestination: this.memoryDestination,
    };
    const memory = new Map<number, number>();
    this.history.push({ restore: () => Object.assign(this, state), memory });
    if (this.history.length > MICRO_HISTORY_LIMIT) this.history.shift();
    this.recordingMemory = memory;
  }
  private memory = new Uint8Array(MEM_SIZE);
  private registerFile = new Uint32Array(REGISTER_COUNT);

  private pcValue = CODE_START;
  private spValue = SP_INITIAL;
  private irValue = 0;
  private marValue = 0;
  private mdrValue = 0;
  private flagsValue: CpuFlags = { Z: false, N: false, C: false, V: false };

  private phaseValue: CpuPhase = 'FETCH';
  private statusValue: CpuStatus = 'RUNNING';
  private faultValue: CpuFault | null = null;
  private instructionCountValue = 0;
  private session = 0;
  private sequence = 0;
  private microIndex = 0;

  /** Copia del programa cargado para poder repetir `reset()`. */
  private programWords = new Uint32Array(0);
  private programData = new Uint8Array(0);

  // Estado temporal de la instrucción en curso.
  private instructionPc = CODE_START;
  private decoded: DecodedInstruction | null = null;
  private control: ControlSignals | null = null;
  private pendingRegWrite: PendingRegWrite | null = null;
  private pendingPc: number | null = null;
  private pendingFlags: CpuFlags | null = null;
  private haltRequested = false;
  private operands = { A: 0, B: 0, D: 0 };
  private pendingMemory: PendingMemory | null = null;
  private memoryDestination = false;

  constructor(program?: Program) {
    if (program) this.load(program);
  }

  // -----------------------------------------------------------------------
  // Carga y reset
  // -----------------------------------------------------------------------

  /** Carga un programa y deja la CPU en el estado inicial de la ISA. */
  load(program: Program): void {
    this.programWords = Uint32Array.from(program.words);
    this.programData = Uint8Array.from(program.dataBytes);
    this.reset();
  }

  /** Repite el estado recién cargado del mismo programa. */
  reset(): void {
    this.history = [];
    this.recordingMemory = null;
    this.memory.fill(0);

    const wordCount = Math.min(this.programWords.length, MAX_CODE_WORDS);
    for (let index = 0; index < wordCount; index += 1) {
      this.writeWordRaw(
        CODE_START + index * WORD_SIZE,
        this.programWords[index] ?? 0,
      );
    }

    const dataCount = Math.min(this.programData.length, MAX_DATA_BYTES);
    this.memory.set(this.programData.subarray(0, dataCount), DATA_START);

    this.registerFile.fill(0);
    this.pcValue = CODE_START;
    this.spValue = SP_INITIAL;
    this.irValue = 0;
    this.marValue = 0;
    this.mdrValue = 0;
    this.flagsValue = { Z: false, N: false, C: false, V: false };
    this.phaseValue = 'FETCH';
    this.microIndex = 0;
    this.instructionPc = CODE_START;
    this.statusValue = 'RUNNING';
    this.faultValue = null;
    this.instructionCountValue = 0;
    this.session += 1;
    this.sequence = 0;
    this.clearInstructionState();
  }

  // -----------------------------------------------------------------------
  // Ejecución
  // -----------------------------------------------------------------------

  /** Avanza exactamente una fase y devuelve su traza. */
  step(): StepTrace {
    if (this.statusValue !== 'RUNNING') return this.stoppedTrace();
    const trace: StepTrace = { phase: this.phaseValue, microOps: [] };
    do {
      const { microOps, phase, micro, address, transfers, before, after, signals, ...details } = this.stepMicro(Infinity);
      trace.microOps.push(...microOps);
      Object.assign(trace, details);
    } while (this.phaseValue === trace.phase && this.statusValue === 'RUNNING');
    return trace;
  }

  /** Ejecuta hasta el final de la instrucción en curso. */
  stepInstruction(): StepTrace[] {
    const traces: StepTrace[] = [];
    while (this.statusValue === 'RUNNING') {
      traces.push(this.step());
      if (this.phaseValue === 'FETCH') break;
    }
    return traces;
  }

  /** Ejecuta una microoperación y emite únicamente las transferencias de ese reloj. */
  stepMicro(maxInstructions = MAX_DEFAULT_STEPS): MicroTrace {
    if (this.statusValue === 'RUNNING') this.rememberMicro();
    const before = this.snapshot();
    const phase = this.phaseValue;
    const index = this.microIndex;
    const prefix = { FETCH: 'F', DECODE: 'D', EXECUTE: 'E', WRITEBACK: 'W' }[phase];
    const micro = `${prefix}${index + 1}`;
    const transfers: Transfer[] = [];
    const emit = (path: TransferPath, value: Transfer['value']) => transfers.push({ path, value });
    let trace: StepTrace;

    if (this.statusValue !== 'RUNNING') {
      trace = this.stoppedTrace();
    } else {
      switch (phase) {
        case 'FETCH':
          trace = this.fetchMicro(index, emit, maxInstructions);
          break;
        case 'DECODE':
          trace = index === 0 ? this.decodePhase() : this.readOperands(emit);
          if (trace.decoded) {
            emit('ir-decoder', this.ir);
            emit('decoder-control', trace.decoded.mnemonic);
          }
          break;
        case 'EXECUTE':
          trace = index === 0 ? this.executePhase(emit) : this.memoryMicro(emit, index);
          break;
        case 'WRITEBACK':
          trace = this.writebackPhase(emit);
          break;
      }
      this.microIndex = this.phaseValue === phase ? index + 1 : 0;
      this.sequence += 1;
    }

    this.recordingMemory = null;
    return {
      ...trace,
      micro,
      address: this.instructionPc,
      transfers,
      before,
      after: this.snapshot(),
      signals: observedSignals(trace, transfers),
    };
  }

  /** Ejecuta hasta HALT, FAULT o hasta agotar `maxSteps`. */
  run(maxSteps = MAX_DEFAULT_STEPS): void {
    const limit = Number.isFinite(maxSteps)
      ? Math.max(0, Math.floor(maxSteps))
      : MAX_DEFAULT_STEPS;

    while (this.statusValue === 'RUNNING') {
      if (this.instructionCountValue >= limit) {
        this.phaseValue = 'FETCH';
        this.microIndex = 0;
        this.statusValue = 'FAULT';
        this.faultValue = { code: 'MAX_STEPS_EXCEEDED', pc: this.pcValue };
        this.clearInstructionState();
        return;
      }
      this.stepInstruction();
    }
  }

  // -----------------------------------------------------------------------
  // Fases
  // -----------------------------------------------------------------------

  private fetchMicro(index: number, emit: Emit, maxInstructions: number): StepTrace {
    let operation: string;
    switch (index) {
      case 0:
        this.instructionPc = this.pcValue;
        if (this.instructionCountValue >= maxInstructions) {
          return this.raiseFault('FETCH', 'MAX_STEPS_EXCEEDED', []);
        }
        this.marValue = this.pcValue;
        emit('pc-mar', this.mar);
        operation = `MAR ← PC (0x${hex(this.mar)})`;
        break;
      case 1: {
        const fault = this.wordAccessFault(this.mar);
        if (fault) return this.raiseFault('FETCH', fault, []);
        this.mdrValue = this.readWordRaw(this.mar);
        emit('mar-ram', this.mar);
        emit('control-ram', 'MemRead');
        emit('ram-mdr', this.mdr);
        return {
          phase: 'FETCH',
          microOps: [`MDR ← Mem[MAR] (0x${hex(this.mdr, 8)})`],
          memAccess: { kind: 'R', addr: this.mar, value: this.mdr },
        };
      }
      case 2:
        this.irValue = this.mdr;
        emit('mdr-ir', this.ir);
        operation = `IR ← MDR (0x${hex(this.ir, 8)})`;
        break;
      default:
        this.pcValue = (this.pcValue + WORD_SIZE) >>> 0;
        emit('increment-pc', this.pc);
        operation = `PC ← PC + 4 (0x${hex(this.pc)})`;
        this.phaseValue = 'DECODE';
    }
    return { phase: 'FETCH', microOps: [operation] };
  }

  private decodePhase(): StepTrace {
    const microOps: string[] = [];
    const decoded = decode(this.irValue);

    microOps.push(`opcode ← IR[31:26] (0x${hex(decoded.opcode)})`);

    if (decoded.spec === null) {
      return this.raiseFault('DECODE', 'INVALID_OPCODE', microOps);
    }

    const spec = decoded.spec;
    this.decoded = decoded;
    this.control = controlSignalsFor(spec);

    if (spec.format === 'I') {
      microOps.push(`imm18 ← ${decoded.imm}`);
    } else if (spec.format === 'J') {
      microOps.push(`offset ← extender_signo(IR[25:0]) (${decoded.offset} palabras)`);
    } else {
      microOps.push('imm/offset ← 0 (no usado)');
    }
    microOps.push(`control ← señales de ${spec.mnemonic}`);

    const decodedTrace: NonNullable<StepTrace['decoded']> = {
      opcode: decoded.opcode,
      mnemonic: spec.mnemonic,
      fmt: spec.format,
      fields: instructionFields(decoded),
    };

    if (spec.format === 'R') {
      decodedTrace.rd = decoded.rd;
      decodedTrace.rs1 = decoded.rs1;
      decodedTrace.rs2 = decoded.rs2;
    } else if (spec.format === 'I') {
      decodedTrace.rd = decoded.rd;
      decodedTrace.rs1 = decoded.rs1;
      decodedTrace.imm = decoded.imm;
    }

    return {
      phase: 'DECODE',
      microOps,
      decoded: decodedTrace,
      control: { ...this.control },
    };
  }

  private readOperands(emit: Emit): StepTrace {
    const decoded = this.decoded;
    const spec = decoded?.spec;
    const control = this.control;
    if (!decoded || !spec || !control) return this.raiseFault('DECODE', 'INVALID_OPCODE', []);
    const reads: RegisterRead[] = [];
    const read = (port: RegisterRead['port'], index: number) => {
      const value = this.readReg(index);
      this.operands[port] = value;
      reads.push({ port, reg: `R${index}`, value });
    };

    if (spec.operands.some(({ kind }) => kind === 'rs1' || kind === 'mem')) {
      read('A', decoded.rs1);
      emit('register-a', this.operands.A);
    }
    if (spec.operands.some(({ kind }) => kind === 'rs2')) {
      read('B', decoded.rs2);
      emit('register-b', this.operands.B);
    }
    if (spec.mnemonic === 'SW' || spec.mnemonic === 'PUSH') read('D', decoded.rd);
    if (reads.length) emit('decoder-registers', reads.map(({ reg }) => reg).join(', '));
    if (control.ALUSrc) emit('immediate-mux', decoded.imm);
    if (control.ALUSrc || reads.some(({ port }) => port === 'B')) {
      emit('mux-alu', control.ALUSrc ? decoded.imm >>> 0 : this.operands.B);
      emit('control-mux', control.ALUSrc ? 'Inmediato' : 'Registro');
    }

    this.phaseValue = 'EXECUTE';
    return {
      phase: 'DECODE',
      regReads: reads,
      microOps: reads.length
        ? reads.map(({ reg, port, value }) => `${port} ← ${reg} (0x${hex(value, 8)})`)
        : [control.ALUSrc ? `MUX B ← inmediato (${decoded.imm})` : 'La instrucción no lee registros'],
    };
  }

  private executePhase(emit: Emit): StepTrace {
    const microOps: string[] = [];
    const decoded = this.decoded;
    const control = this.control;

    if (!decoded || !decoded.spec || !control) {
      return this.raiseFault('EXECUTE', 'INVALID_OPCODE', microOps);
    }

    this.pendingRegWrite = null;
    this.pendingPc = null;
    this.pendingFlags = null;
    this.haltRequested = false;

    const mnemonic = decoded.spec.mnemonic;
    const trace: StepTrace = { phase: 'EXECUTE', microOps };
    const { A: a, B: b, D: storeValue } = this.operands;
    let result: number | null = null;
    let flags: CpuFlags | null = null;

    const setAlu = (
      op: string,
      left: number,
      right: number,
      aluResult: number,
      aluFlags: CpuFlags,
    ): void => {
      trace.alu = {
        op,
        a: left >>> 0,
        b: right >>> 0,
        result: aluResult >>> 0,
        flags: { ...aluFlags },
      };
    };

    switch (mnemonic) {
      case 'ADD': {
        const addend = b >>> 0;
        const total = a + addend;
        const res = total >>> 0;
        const carry = total > 0xffffffff;
        const overflow = this.addOverflow(a, addend, res);
        flags = this.arithmeticFlags(res, carry, overflow);
        result = res;
        setAlu(control.ALUOp, a, addend, res, flags);
        microOps.push(
          `ALU ADD: 0x${hex(a, 8)} + 0x${hex(addend, 8)} = 0x${hex(res, 8)}`,
        );
        break;
      }

      case 'SUB': {
        const subtrahend = b >>> 0;
        const res = (a - subtrahend) >>> 0;
        const carry = a >= subtrahend;
        const overflow = this.subOverflow(a, subtrahend, res);
        flags = this.arithmeticFlags(res, carry, overflow);
        result = res;
        setAlu(control.ALUOp, a, subtrahend, res, flags);
        microOps.push(
          `ALU SUB: 0x${hex(a, 8)} − 0x${hex(subtrahend, 8)} = 0x${hex(res, 8)}`,
        );
        break;
      }

      case 'MUL': {
        const res = Math.imul(a | 0, b | 0) >>> 0;
        flags = this.znFlags(res);
        result = res;
        setAlu(control.ALUOp, a, b, res, flags);
        microOps.push(
          `ALU MUL: 0x${hex(a, 8)} × 0x${hex(b, 8)} = 0x${hex(res, 8)}`,
        );
        break;
      }

      case 'DIV':
      case 'MOD': {
        const dividend = a | 0;
        const divisor = b | 0;
        if (divisor === 0) {
          return this.raiseFault('EXECUTE', 'DIV_BY_ZERO', microOps);
        }
        const res =
          mnemonic === 'DIV'
            ? Math.trunc(dividend / divisor) >>> 0
            : (dividend % divisor) >>> 0;
        flags = { ...this.flagsValue };
        result = res;
        setAlu(control.ALUOp, a, b, res, flags);
        microOps.push(`ALU ${mnemonic}: resultado 0x${hex(res, 8)}`);
        break;
      }

      case 'AND':
      case 'OR':
      case 'XOR': {
        const res =
          mnemonic === 'AND'
            ? (a & b) >>> 0
            : mnemonic === 'OR'
              ? (a | b) >>> 0
              : (a ^ b) >>> 0;
        flags = this.znFlags(res);
        result = res;
        setAlu(control.ALUOp, a, b, res, flags);
        microOps.push(`ALU ${mnemonic}: resultado 0x${hex(res, 8)}`);
        break;
      }

      case 'NOT': {
        const res = ~a >>> 0;
        flags = this.znFlags(res);
        result = res;
        setAlu(control.ALUOp, a, 0, res, flags);
        microOps.push(`ALU NOT: ~0x${hex(a, 8)} = 0x${hex(res, 8)}`);
        break;
      }

      case 'SHL':
      case 'SHR':
      case 'SAR': {
        const amount = b & 31;
        const res = this.shift(a, amount, mnemonic);
        flags = this.znFlags(res);
        result = res;
        setAlu(control.ALUOp, a, b, res, flags);
        microOps.push(`ALU ${mnemonic}: desplazamiento ${amount}`);
        break;
      }

      case 'SHLI':
      case 'SHRI': {
        const amount = decoded.imm & 31;
        const res =
          mnemonic === 'SHLI' ? (a << amount) >>> 0 : a >>> amount;
        flags = this.znFlags(res);
        result = res;
        setAlu(control.ALUOp, a, amount, res, flags);
        microOps.push(`ALU ${mnemonic}: desplazamiento ${amount}`);
        break;
      }

      case 'CMP': {
        const subtrahend = b >>> 0;
        const res = (a - subtrahend) >>> 0;
        const carry = a >= subtrahend;
        const overflow = this.subOverflow(a, subtrahend, res);
        flags = this.arithmeticFlags(res, carry, overflow);
        setAlu(control.ALUOp, a, subtrahend, res, flags);
        microOps.push(
          `ALU SUB (CMP): 0x${hex(a, 8)} − 0x${hex(subtrahend, 8)} = 0x${hex(res, 8)}`,
        );
        break;
      }

      case 'MOV': {
        const res = a;
        flags = { ...this.flagsValue };
        result = res;
        setAlu(control.ALUOp, a, 0, res, flags);
        microOps.push(`MOV: R${decoded.rd} ← R${decoded.rs1}`);
        break;
      }

      case 'ADDI': {
        const immediate = decoded.imm >>> 0;
        const total = a + immediate;
        const res = total >>> 0;
        const carry = total > 0xffffffff;
        const overflow = this.addOverflow(a, immediate, res);
        flags = this.arithmeticFlags(res, carry, overflow);
        result = res;
        setAlu(control.ALUOp, a, immediate, res, flags);
        microOps.push(
          `ALU ADD: 0x${hex(a, 8)} + (${decoded.imm}) = 0x${hex(res, 8)}`,
        );
        break;
      }

      case 'ANDI':
      case 'ORI': {
        const immediate = decoded.imm >>> 0;
        const res =
          mnemonic === 'ANDI' ? (a & immediate) >>> 0 : (a | immediate) >>> 0;
        flags = this.znFlags(res);
        result = res;
        setAlu(control.ALUOp, a, immediate, res, flags);
        microOps.push(
          `ALU ${mnemonic}: 0x${hex(a, 8)} con imm ${decoded.imm}`,
        );
        break;
      }

      case 'CMPI': {
        const immediate = decoded.imm >>> 0;
        const res = (a - immediate) >>> 0;
        const carry = a >= immediate;
        const overflow = this.subOverflow(a, immediate, res);
        flags = this.arithmeticFlags(res, carry, overflow);
        setAlu(control.ALUOp, a, immediate, res, flags);
        microOps.push(
          `ALU SUB (CMPI): 0x${hex(a, 8)} − (${decoded.imm}) = 0x${hex(res, 8)}`,
        );
        break;
      }

      case 'LUI': {
        const res = (decoded.imm << 14) >>> 0;
        flags = { ...this.flagsValue };
        result = res;
        setAlu(control.ALUOp, 0, decoded.imm, res, flags);
        microOps.push(`LUI: R${decoded.rd} ← ${decoded.imm} << 14`);
        break;
      }

      case 'LW':
      case 'SW': {
        const addr = (a + decoded.imm) >>> 0;
        const accessFault = this.wordAccessFault(addr);
        if (accessFault) {
          return this.raiseFault('EXECUTE', accessFault, microOps);
        }

        microOps.push(
          `EA ← R${decoded.rs1} (0x${hex(a)}) + ${decoded.imm} = 0x${hex(addr)}`,
        );
        setAlu(
          control.ALUOp,
          a,
          decoded.imm >>> 0,
          addr,
          { ...this.flagsValue },
        );
        this.marValue = addr;
        emit('alu-mar', addr);
        this.pendingMemory = mnemonic === 'LW'
          ? { kind: 'R', destination: 'register', stack: false }
          : { kind: 'W', value: storeValue, source: 'registers-mdr' };
        break;
      }

      case 'PUSH':
      case 'CALL': {
        const newSp = this.spValue - WORD_SIZE;
        if (newSp < STACK_LIMIT) {
          return this.raiseFault('EXECUTE', 'STACK_OVERFLOW', microOps);
        }

        const accessFault = this.wordAccessFault(newSp);
        if (accessFault) {
          return this.raiseFault('EXECUTE', accessFault, microOps);
        }

        this.spValue = newSp;
        this.marValue = newSp;
        emit('sp-mar', newSp);
        microOps.push(`SP ← SP − 4 (0x${hex(newSp)})`);
        microOps.push(`MAR ← SP (0x${hex(newSp)})`);
        this.pendingMemory = mnemonic === 'CALL'
          ? { kind: 'W', value: this.pc, source: 'pc-mdr' }
          : { kind: 'W', value: storeValue, source: 'registers-mdr' };
        if (mnemonic === 'CALL') this.prepareBranch(decoded.offset, microOps, emit);
        break;
      }

      case 'POP':
      case 'RET': {
        if (this.spValue >= STACK_BASE) {
          return this.raiseFault('EXECUTE', 'STACK_UNDERFLOW', microOps);
        }

        const addr = this.spValue;
        const accessFault = this.wordAccessFault(addr);
        if (accessFault) {
          return this.raiseFault('EXECUTE', accessFault, microOps);
        }

        this.marValue = addr;
        emit('sp-mar', addr);
        this.pendingMemory = {
          kind: 'R', destination: mnemonic === 'POP' ? 'register' : 'pc', stack: true,
        };
        microOps.push(`MAR ← SP (0x${hex(addr)})`);
        break;
      }

      case 'JMP': {
        this.prepareBranch(decoded.offset, microOps, emit);
        break;
      }

      case 'BEQ':
      case 'BNE':
      case 'BLT':
      case 'BGE':
      case 'BGT':
      case 'BLE': {
        const taken = this.branchTaken(mnemonic, this.flagsValue);
        emit('flags-control', taken ? 'Salto tomado' : 'Salto no tomado');
        microOps.push(
          `condición ${mnemonic}: ${taken ? 'tomada' : 'no tomada'}`,
        );
        if (taken) this.prepareBranch(decoded.offset, microOps, emit);
        break;
      }

      case 'NOP': {
        microOps.push('sin operación');
        break;
      }

      case 'HALT': {
        this.haltRequested = true;
        microOps.push('HALT solicitado');
        break;
      }

      default:
        return this.raiseFault('EXECUTE', 'INVALID_OPCODE', microOps);
    }

    this.pendingFlags = flags;
    if (control.RegWrite && result !== null) {
      this.pendingRegWrite = {
        index: decoded.rd,
        oldValue: this.readReg(decoded.rd),
        newValue: result >>> 0,
      };
    }

    if (trace.alu) {
      emit('control-alu', trace.alu.op);
      emit('alu-result', trace.alu.result);
    }
    if (!this.pendingMemory) this.phaseValue = 'WRITEBACK';
    return trace;
  }

  private memoryMicro(emit: Emit, index: number): StepTrace {
    const memory = this.pendingMemory;
    const decoded = this.decoded;
    if (!memory || !decoded) return this.raiseFault('EXECUTE', 'INVALID_OPCODE', []);
    const trace: StepTrace = { phase: 'EXECUTE', microOps: [] };
    if (memory.kind === 'W' && index === 1) {
      this.mdrValue = memory.value;
      emit(memory.source, this.mdr);
      trace.microOps.push(`MDR ← ${memory.source === 'pc-mdr' ? 'PC' : 'registro fuente'} (0x${hex(this.mdr, 8)})`);
      return trace;
    }

    emit('mar-ram', this.mar);
    emit('control-ram', memory.kind === 'R' ? 'MemRead' : 'MemWrite');
    if (memory.kind === 'R') {
      this.mdrValue = this.readWordRaw(this.mar);
      emit('ram-mdr', this.mdr);
      trace.microOps.push(`MDR ← Mem[MAR] (0x${hex(this.mdr, 8)})`);
      if (memory.stack) {
        this.spValue += WORD_SIZE;
        trace.microOps.push(`SP ← SP + 4 (0x${hex(this.sp)})`);
      }
      if (memory.destination === 'pc') {
        this.pendingPc = this.mdr;
      } else {
        this.pendingRegWrite = {
          index: decoded.rd, oldValue: this.readReg(decoded.rd), newValue: this.mdr,
        };
      }
      this.memoryDestination = true;
    } else {
      this.writeWordRaw(this.mar, this.mdr);
      emit('mdr-ram', this.mdr);
      trace.microOps.push(`Mem[MAR] ← MDR (0x${hex(this.mdr, 8)})`);
    }

    trace.memAccess = { kind: memory.kind, addr: this.mar, value: this.mdr };
    this.pendingMemory = null;
    this.phaseValue = 'WRITEBACK';
    return trace;
  }

  private writebackPhase(emit: Emit): StepTrace {
    const microOps: string[] = [];
    const decoded = this.decoded;
    const control = this.control;

    if (!decoded || !control) {
      return this.raiseFault('WRITEBACK', 'INVALID_OPCODE', microOps);
    }

    const regWrites: { reg: string; old: number; new: number }[] = [];

    if (control.FlagsWrite && this.pendingFlags) {
      this.flagsValue = { ...this.pendingFlags };
      emit('result-flags', 'Z · N · C · V');
      microOps.push(
        `FLAGS ← Z=${Number(this.flagsValue.Z)} N=${Number(this.flagsValue.N)} C=${Number(this.flagsValue.C)} V=${Number(this.flagsValue.V)}`,
      );
    }

    if (this.pendingRegWrite) {
      const { index, oldValue, newValue } = this.pendingRegWrite;
      if (index === 0) {
        microOps.push('R0 ← valor ignorado (R0 siempre vale 0)');
      } else {
        this.registerFile[index] = newValue >>> 0;
        emit(this.memoryDestination ? 'mdr-writeback' : 'alu-writeback', newValue);
        emit('writeback-registers', newValue);
        regWrites.push({
          reg: `R${index}`,
          old: oldValue >>> 0,
          new: newValue >>> 0,
        });
        microOps.push(`R${index} ← 0x${hex(newValue, 8)}`);
      }
    }

    if (this.pendingPc !== null) {
      this.pcValue = this.pendingPc >>> 0;
      emit(this.memoryDestination ? 'mdr-pc' : 'branch-pc', this.pcValue);
      microOps.push(`PC ← 0x${hex(this.pcValue)}`);
    }

    if (this.haltRequested) {
      this.statusValue = 'HALTED';
      microOps.push('Estado ← HALTED');
    }

    this.instructionCountValue += 1;
    microOps.push(`Instrucción completada (#${this.instructionCountValue})`);

    this.clearInstructionState();
    this.phaseValue = 'FETCH';

    return regWrites.length > 0
      ? { phase: 'WRITEBACK', microOps, regWrites }
      : { phase: 'WRITEBACK', microOps };
  }

  // -----------------------------------------------------------------------
  // Getters de estado
  // -----------------------------------------------------------------------

  /** Estado público en el límite del micropaso. La RAM permanece en el motor. */
  snapshot(): CpuSnapshot {
    return {
      session: this.session,
      sequence: this.sequence,
      phase: this.phase,
      status: this.status,
      fault: this.fault,
      instructions: this.instructionCount,
      pc: this.pc,
      sp: this.sp,
      ir: this.ir,
      mar: this.mar,
      mdr: this.mdr,
      flags: this.flags,
      registers: this.registers,
    };
  }

  get pc(): number {
    return this.pcValue;
  }

  get sp(): number {
    return this.spValue;
  }

  get ir(): number {
    return this.irValue;
  }

  get mar(): number {
    return this.marValue;
  }

  get mdr(): number {
    return this.mdrValue;
  }

  get flags(): CpuFlags {
    return { ...this.flagsValue };
  }

  get phase(): CpuPhase {
    return this.phaseValue;
  }

  get status(): CpuStatus {
    return this.statusValue;
  }

  get fault(): CpuFault | null {
    return this.faultValue ? { ...this.faultValue } : null;
  }

  get instructionCount(): number {
    return this.instructionCountValue;
  }

  get registers(): readonly number[] {
    return Array.from(this.registerFile);
  }

  getRegister(index: number): number {
    if (index < 0 || index >= REGISTER_COUNT) return 0;
    return this.readReg(index);
  }

  getRegisters(): readonly number[] {
    return this.registers;
  }

  readByte(address: number): number {
    return this.memory[address] ?? 0;
  }

  readWord(address: number): number {
    return this.readWordRaw(address);
  }

  // -----------------------------------------------------------------------
  // Utilidades internas
  // -----------------------------------------------------------------------

  private clearInstructionState(): void {
    this.decoded = null;
    this.control = null;
    this.pendingRegWrite = null;
    this.pendingPc = null;
    this.pendingFlags = null;
    this.haltRequested = false;
    this.pendingMemory = null;
    this.memoryDestination = false;
    this.operands = { A: 0, B: 0, D: 0 };
  }

  private readReg(index: number): number {
    if (index === 0 || index < 0 || index >= REGISTER_COUNT) return 0;
    return this.registerFile[index] >>> 0;
  }

  private readWordRaw(address: number): number {
    return (
      (this.memory[address] |
        (this.memory[address + 1] << 8) |
        (this.memory[address + 2] << 16) |
        (this.memory[address + 3] << 24)) >>>
      0
    );
  }

  private writeWordRaw(address: number, value: number): void {
    for (let i = 0; i < WORD_SIZE; i += 1) {
      if (this.recordingMemory && !this.recordingMemory.has(address + i)) {
        this.recordingMemory.set(address + i, this.memory[address + i]);
      }
    }
    const word = value >>> 0;
    this.memory[address] = word & 0xff;
    this.memory[address + 1] = (word >>> 8) & 0xff;
    this.memory[address + 2] = (word >>> 16) & 0xff;
    this.memory[address + 3] = (word >>> 24) & 0xff;
  }

  private wordAccessFault(address: number): CpuFaultCode | null {
    if (address % WORD_SIZE !== 0) return 'MISALIGNED_ACCESS';
    if (address < 0 || address + WORD_SIZE > MEM_SIZE) {
      return 'MEM_OUT_OF_RANGE';
    }
    return null;
  }

  private arithmeticFlags(
    result: number,
    carry: boolean,
    overflow: boolean,
  ): CpuFlags {
    return {
      Z: result === 0,
      N: (result & 0x80000000) !== 0,
      C: carry,
      V: overflow,
    };
  }

  private znFlags(result: number): CpuFlags {
    return {
      Z: result === 0,
      N: (result & 0x80000000) !== 0,
      C: this.flagsValue.C,
      V: this.flagsValue.V,
    };
  }

  private addOverflow(a: number, b: number, result: number): boolean {
    return ((~(a ^ b) & (a ^ result) & 0x80000000) !== 0);
  }

  private subOverflow(a: number, b: number, result: number): boolean {
    return (((a ^ b) & (a ^ result) & 0x80000000) !== 0);
  }

  private shift(value: number, amount: number, mnemonic: string): number {
    if (mnemonic === 'SHL') return (value << amount) >>> 0;
    if (mnemonic === 'SHR') return value >>> amount;
    return (value | 0) >> amount >>> 0;
  }

  private prepareBranch(offsetWords: number, microOps: string[], emit: Emit): void {
    const target = (this.pc + offsetWords * WORD_SIZE) >>> 0;
    this.pendingPc = target;
    emit('decoder-branch', offsetWords);
    emit('pc-branch', this.pc);
    microOps.push(`destino ← PC siguiente + (${offsetWords}) × 4 = 0x${hex(target)}`);
  }

  private branchTaken(mnemonic: string, flags: CpuFlags): boolean {
    switch (mnemonic) {
      case 'BEQ':
        return flags.Z;
      case 'BNE':
        return !flags.Z;
      case 'BLT':
        return flags.N !== flags.V;
      case 'BGE':
        return flags.N === flags.V;
      case 'BGT':
        return !flags.Z && flags.N === flags.V;
      case 'BLE':
        return flags.Z || flags.N !== flags.V;
      default:
        return false;
    }
  }

  private raiseFault(
    phase: CpuPhase,
    code: CpuFaultCode,
    microOps: string[],
  ): StepTrace {
    this.phaseValue = phase;
    this.statusValue = 'FAULT';
    this.faultValue = { code, pc: this.instructionPc };
    microOps.push(`Excepción: ${code} (PC=0x${hex(this.instructionPc)})`);
    this.clearInstructionState();
    return { phase, microOps };
  }

  private stoppedTrace(): StepTrace {
    const microOps = [`CPU detenida (${this.statusValue})`];
    if (this.faultValue) {
      microOps.push(
        `Fallo ${this.faultValue.code} en PC 0x${hex(this.faultValue.pc)}`,
      );
    }
    return { phase: this.phaseValue, microOps };
  }
}
