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
import {
  CODE_START,
  DATA_START,
  MEM_SIZE,
  SP_INITIAL,
  STACK_BASE,
  STACK_LIMIT,
  WORD_SIZE,
  controlSignalsFor,
  decode,
  type ControlSignals,
  type DecodedInstruction,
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
  };
  control?: ControlSignals;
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

interface PendingRegWrite {
  index: number;
  oldValue: number;
  newValue: number;
}

const REGISTER_COUNT = 16;
const MAX_DEFAULT_STEPS = 100000;

function hex(value: number, width = 4): string {
  return (value >>> 0).toString(16).toUpperCase().padStart(width, '0');
}

/** CPU EDU-32 con ejecución fase a fase y trazas didácticas. */
export class CPU {
  private memory = new Uint8Array(MEM_SIZE);
  private registerFile = new Uint32Array(REGISTER_COUNT);

  private pcValue = CODE_START;
  private spValue = SP_INITIAL;
  private irValue = 0;
  private flagsValue: CpuFlags = { Z: false, N: false, C: false, V: false };

  private phaseValue: CpuPhase = 'FETCH';
  private statusValue: CpuStatus = 'RUNNING';
  private faultValue: CpuFault | null = null;
  private instructionCountValue = 0;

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
    this.memory.fill(0);

    const codeCapacity = Math.floor((MEM_SIZE - CODE_START) / WORD_SIZE);
    const wordCount = Math.min(this.programWords.length, codeCapacity);
    for (let index = 0; index < wordCount; index += 1) {
      this.writeWordRaw(
        CODE_START + index * WORD_SIZE,
        this.programWords[index] ?? 0,
      );
    }

    const dataCapacity = MEM_SIZE - DATA_START;
    const dataCount = Math.min(this.programData.length, dataCapacity);
    this.memory.set(this.programData.subarray(0, dataCount), DATA_START);

    this.registerFile.fill(0);
    this.pcValue = CODE_START;
    this.spValue = SP_INITIAL;
    this.irValue = 0;
    this.flagsValue = { Z: false, N: false, C: false, V: false };
    this.phaseValue = 'FETCH';
    this.statusValue = 'RUNNING';
    this.faultValue = null;
    this.instructionCountValue = 0;
    this.clearInstructionState();
  }

  // -----------------------------------------------------------------------
  // Ejecución
  // -----------------------------------------------------------------------

  /** Avanza exactamente una fase y devuelve su traza. */
  step(): StepTrace {
    if (this.statusValue !== 'RUNNING') {
      return this.stoppedTrace();
    }

    switch (this.phaseValue) {
      case 'FETCH':
        return this.fetchPhase();
      case 'DECODE':
        return this.decodePhase();
      case 'EXECUTE':
        return this.executePhase();
      case 'WRITEBACK':
        return this.writebackPhase();
    }
  }

  /** Ejecuta las cuatro fases de una instrucción y devuelve sus trazas. */
  stepInstruction(): StepTrace[] {
    const traces: StepTrace[] = [];
    for (let phase = 0; phase < 4; phase += 1) {
      if (this.statusValue !== 'RUNNING') break;
      traces.push(this.step());
    }
    return traces;
  }

  /** Ejecuta hasta HALT, FAULT o hasta agotar `maxSteps`. */
  run(maxSteps = MAX_DEFAULT_STEPS): void {
    const limit = Number.isFinite(maxSteps)
      ? Math.max(0, Math.floor(maxSteps))
      : MAX_DEFAULT_STEPS;

    while (this.statusValue === 'RUNNING') {
      if (this.instructionCountValue >= limit) {
        this.phaseValue = 'FETCH';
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

  private fetchPhase(): StepTrace {
    const microOps: string[] = [];
    const mar = this.pcValue >>> 0;
    this.instructionPc = mar;

    microOps.push(`MAR ← PC (0x${hex(mar)})`);

    const accessFault = this.wordAccessFault(mar);
    if (accessFault) {
      return this.raiseFault('FETCH', accessFault, microOps);
    }

    const word = this.readWordRaw(mar);
    microOps.push(`MDR ← Mem[MAR] (0x${hex(word, 8)})`);
    this.irValue = word;
    microOps.push(`IR ← MDR (0x${hex(word, 8)})`);

    this.pcValue = (this.pcValue + WORD_SIZE) >>> 0;
    microOps.push(`PC ← PC + 4 (0x${hex(this.pcValue)})`);

    this.phaseValue = 'DECODE';
    return { phase: 'FETCH', microOps };
  }

  private decodePhase(): StepTrace {
    const microOps: string[] = [];
    const decoded = decode(this.irValue);

    microOps.push(`opcode ← IR[31:26] (0x${hex(decoded.opcode)})`);
    microOps.push(`rd ← IR[25:22] (R${decoded.rd})`);
    microOps.push(`rs1 ← IR[21:18] (R${decoded.rs1})`);
    microOps.push(`rs2 ← IR[17:14] (R${decoded.rs2})`);

    if (decoded.spec === null) {
      return this.raiseFault('DECODE', 'INVALID_OPCODE', microOps);
    }

    const spec = decoded.spec;
    this.decoded = decoded;
    this.control = controlSignalsFor(spec);

    if (spec.format === 'I') {
      microOps.push(`imm ← extender_signo(IR[17:0]) (${decoded.imm})`);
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

    this.phaseValue = 'EXECUTE';
    return {
      phase: 'DECODE',
      microOps,
      decoded: decodedTrace,
      control: { ...this.control },
    };
  }

  private executePhase(): StepTrace {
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
    const a = this.readReg(decoded.rs1);
    const b = this.readReg(decoded.rs2);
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
        setAlu(control.ALUOp, a, amount, res, flags);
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
        setAlu(control.ALUOp, decoded.imm, 14, res, flags);
        microOps.push(`LUI: R${decoded.rd} ← ${decoded.imm} << 14`);
        break;
      }

      case 'LW': {
        const addr = (a + decoded.imm) >>> 0;
        const accessFault = this.wordAccessFault(addr);
        if (accessFault) {
          return this.raiseFault('EXECUTE', accessFault, microOps);
        }

        microOps.push(
          `EA ← R${decoded.rs1} (0x${hex(a)}) + ${decoded.imm} = 0x${hex(addr)}`,
        );
        const value = this.readWordRaw(addr);
        trace.memAccess = { kind: 'R', addr, value };
        setAlu(
          control.ALUOp,
          a,
          decoded.imm >>> 0,
          addr,
          { ...this.flagsValue },
        );
        microOps.push(`MDR ← Mem[0x${hex(addr)}] (0x${hex(value, 8)})`);
        result = value;
        break;
      }

      case 'SW': {
        const addr = (a + decoded.imm) >>> 0;
        const accessFault = this.wordAccessFault(addr);
        if (accessFault) {
          return this.raiseFault('EXECUTE', accessFault, microOps);
        }

        const value = this.readReg(decoded.rd);
        this.writeWordRaw(addr, value);
        trace.memAccess = { kind: 'W', addr, value };
        setAlu(
          control.ALUOp,
          a,
          decoded.imm >>> 0,
          addr,
          { ...this.flagsValue },
        );
        microOps.push(
          `EA ← R${decoded.rs1} (0x${hex(a)}) + ${decoded.imm} = 0x${hex(addr)}`,
        );
        microOps.push(`Mem[0x${hex(addr)}] ← R${decoded.rd} (0x${hex(value, 8)})`);
        break;
      }

      case 'PUSH': {
        const value = this.readReg(decoded.rd);
        const newSp = this.spValue - WORD_SIZE;
        if (newSp < STACK_LIMIT) {
          return this.raiseFault('EXECUTE', 'STACK_OVERFLOW', microOps);
        }

        const accessFault = this.wordAccessFault(newSp);
        if (accessFault) {
          return this.raiseFault('EXECUTE', accessFault, microOps);
        }

        this.spValue = newSp;
        this.writeWordRaw(newSp, value);
        trace.memAccess = { kind: 'W', addr: newSp, value };
        microOps.push(`SP ← SP − 4 (0x${hex(newSp)})`);
        microOps.push(`Mem[0x${hex(newSp)}] ← R${decoded.rd} (0x${hex(value, 8)})`);
        break;
      }

      case 'POP': {
        if (this.spValue >= STACK_BASE) {
          return this.raiseFault('EXECUTE', 'STACK_UNDERFLOW', microOps);
        }

        const addr = this.spValue;
        const accessFault = this.wordAccessFault(addr);
        if (accessFault) {
          return this.raiseFault('EXECUTE', accessFault, microOps);
        }

        const value = this.readWordRaw(addr);
        this.spValue = (this.spValue + WORD_SIZE) >>> 0;
        trace.memAccess = { kind: 'R', addr, value };
        microOps.push(`MDR ← Mem[SP] (0x${hex(value, 8)})`);
        microOps.push(`SP ← SP + 4 (0x${hex(this.spValue)})`);
        result = value;
        break;
      }

      case 'JMP': {
        const target = this.branchTarget(decoded.offset);
        this.pendingPc = target;
        microOps.push(
          `destino ← PC siguiente + (${decoded.offset}) × 4 = 0x${hex(target)}`,
        );
        break;
      }

      case 'CALL': {
        const newSp = this.spValue - WORD_SIZE;
        if (newSp < STACK_LIMIT) {
          return this.raiseFault('EXECUTE', 'STACK_OVERFLOW', microOps);
        }

        const accessFault = this.wordAccessFault(newSp);
        if (accessFault) {
          return this.raiseFault('EXECUTE', accessFault, microOps);
        }

        const returnAddress = this.pcValue;
        this.spValue = newSp;
        this.writeWordRaw(newSp, returnAddress);
        trace.memAccess = { kind: 'W', addr: newSp, value: returnAddress };
        microOps.push(`SP ← SP − 4 (0x${hex(newSp)})`);
        microOps.push(`Mem[0x${hex(newSp)}] ← PC siguiente (0x${hex(returnAddress)})`);

        const target = this.branchTarget(decoded.offset);
        this.pendingPc = target;
        microOps.push(
          `destino ← PC siguiente + (${decoded.offset}) × 4 = 0x${hex(target)}`,
        );
        break;
      }

      case 'RET': {
        if (this.spValue >= STACK_BASE) {
          return this.raiseFault('EXECUTE', 'STACK_UNDERFLOW', microOps);
        }

        const addr = this.spValue;
        const accessFault = this.wordAccessFault(addr);
        if (accessFault) {
          return this.raiseFault('EXECUTE', accessFault, microOps);
        }

        const returnAddress = this.readWordRaw(addr);
        this.spValue = (this.spValue + WORD_SIZE) >>> 0;
        this.pendingPc = returnAddress;
        trace.memAccess = { kind: 'R', addr, value: returnAddress };
        microOps.push(`PC ← Mem[SP] (0x${hex(returnAddress)})`);
        microOps.push(`SP ← SP + 4 (0x${hex(this.spValue)})`);
        break;
      }

      case 'BEQ':
      case 'BNE':
      case 'BLT':
      case 'BGE':
      case 'BGT':
      case 'BLE': {
        const taken = this.branchTaken(mnemonic, this.flagsValue);
        microOps.push(
          `condición ${mnemonic}: ${taken ? 'tomada' : 'no tomada'}`,
        );
        if (taken) {
          const target = this.branchTarget(decoded.offset);
          this.pendingPc = target;
          microOps.push(
            `destino ← PC siguiente + (${decoded.offset}) × 4 = 0x${hex(target)}`,
          );
        }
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

    this.phaseValue = 'WRITEBACK';
    return trace;
  }

  private writebackPhase(): StepTrace {
    const microOps: string[] = [];
    const decoded = this.decoded;
    const control = this.control;

    if (!decoded || !control) {
      return this.raiseFault('WRITEBACK', 'INVALID_OPCODE', microOps);
    }

    const regWrites: { reg: string; old: number; new: number }[] = [];

    if (control.FlagsWrite && this.pendingFlags) {
      this.flagsValue = { ...this.pendingFlags };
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
      microOps.push(`PC ← 0x${hex(this.pcValue)}`);
    }

    if (this.haltRequested) {
      this.statusValue = 'HALTED';
      microOps.push('Estado ← HALTED');
    }

    this.instructionCountValue += 1;
    microOps.push(`Instrucción completada (#${this.instructionCountValue})`);

    this.pendingPc = null;
    this.pendingRegWrite = null;
    this.pendingFlags = null;
    this.haltRequested = false;
    this.decoded = null;
    this.control = null;
    this.phaseValue = 'FETCH';

    return regWrites.length > 0
      ? { phase: 'WRITEBACK', microOps, regWrites }
      : { phase: 'WRITEBACK', microOps };
  }

  // -----------------------------------------------------------------------
  // Getters de estado
  // -----------------------------------------------------------------------

  get pc(): number {
    return this.pcValue;
  }

  get sp(): number {
    return this.spValue;
  }

  get ir(): number {
    return this.irValue;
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
    this.instructionPc = this.pcValue;
    this.decoded = null;
    this.control = null;
    this.pendingRegWrite = null;
    this.pendingPc = null;
    this.pendingFlags = null;
    this.haltRequested = false;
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

  private branchTarget(offsetWords: number): number {
    return (this.pcValue + offsetWords * WORD_SIZE) >>> 0;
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
    this.decoded = null;
    this.control = null;
    this.pendingRegWrite = null;
    this.pendingPc = null;
    this.pendingFlags = null;
    this.haltRequested = false;
    return { phase, microOps };
  }

  private stoppedTrace(): StepTrace {
    const microOps = [`CPU detenida (${this.statusValue})`];
    if (this.faultValue) {
      microOps.push(
        `Fault ${this.faultValue.code} en PC 0x${hex(this.faultValue.pc)}`,
      );
    }
    return { phase: this.phaseValue, microOps };
  }
}
