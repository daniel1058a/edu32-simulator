/**
 * Núcleo de la CPU: registros, ciclo de instrucción por micropasos (AGENTS.md §4) y
 * errores `CpuFault` (§3).
 *
 * Cada micropaso emite un `MicroStepEvent` que la UI anima; el adaptador
 * `src/adapters/microStepToDatapath.ts` lo convierte en `DatapathState`.
 *
 * Programas de micropasos por instrucción (F1 y F2 siempre; el resto se omite si no
 * aplica, como dicen §4 para NOP y los saltos):
 *
 * | Instrucción                          | Micropasos          |
 * |--------------------------------------|---------------------|
 * | NOP, HLT                             | F1 F2 D1            |
 * | NOT, NEG, INC, DEC                   | F1 F2 D1 E2 W1      |
 * | LDA / ALU inmediato                  | F1 F2 D1 E2 W1      |
 * | LDA / ALU directo o indirecto        | F1 F2 D1 E1 E2 W1   |
 * | CMP inmediato                        | F1 F2 D1 E2         |
 * | CMP directo o indirecto              | F1 F2 D1 E1 E2      |
 * | STA directo o indirecto              | F1 F2 D1 E1 W1      |
 * | JMP                                  | F1 F2 D1 W1         |
 * | JZ JNZ JN JC JV (si salta)           | F1 F2 D1 W1         |
 * | JZ JNZ JN JC JV (si no salta)        | F1 F2 D1            |
 * | CALL, RET, PUSH                      | F1 F2 D1 W1         |
 * | POP                                  | F1 F2 D1 E1 E2 W1   |
 *
 * Decisiones no especificadas en AGENTS.md:
 * - TODO(pregunta): el tipo `CpuSnapshot` del evento no está definido en §4/§5; se
 *   incluyen los registros y el texto simbólico del IR para que el adaptador pueda
 *   construir `DatapathState`.
 * - TODO(pregunta): el modo indirecto hace dos lecturas en E1 (el puntero y el dato).
 * - TODO(pregunta): la condición de los saltos se evalúa en D1 (con el SW vigente) para
 *   poder omitir W1 cuando el salto no se toma.
 * - TODO(pregunta): un bit `r` distinto de 0, o un modo no admitido por el opcode, se
 *   tratan como `INVALID_OPCODE`.
 * - TODO(pregunta): llamar a `stepMicro()`/`stepInstruction()` con la CPU detenida lanza
 *   un `Error` normal, porque §3 no define ningún `CpuFault` para ese caso.
 */

import { alu, type AluOp } from './alu';
import { PROGRAM_START } from './assembler';
import { CpuFault } from './fault';
import {
  FLAG_KEY,
  OPCODES,
  WORD_BYTES,
  WORD_MASK,
  decode,
  disassemble,
  signExtend8,
  type AddressingMode,
  type Flag,
  type Instruction,
  type OpcodeInfo,
  type SwFlags,
} from './isa';
import { Memory, RAM_LAST_ADDRESS } from './memory';
import type { BusId, WireId } from '../types/datapath';

/** Fase del ciclo de instrucción (§4). */
export type MicroPhase = 'FETCH' | 'DECODE' | 'EXECUTE' | 'WRITEBACK';

/** Identificador de micropaso (§4). */
export type MicroStepId = 'F1' | 'F2' | 'D1' | 'E1' | 'E2' | 'W1';

/** Fase a la que pertenece cada micropaso. */
export const PHASE_OF: Readonly<Record<MicroStepId, MicroPhase>> = {
  F1: 'FETCH',
  F2: 'FETCH',
  D1: 'DECODE',
  E1: 'EXECUTE',
  E2: 'EXECUTE',
  W1: 'WRITEBACK',
};

/** Valor de `aluOp` cuando la ALU no participa en el micropaso. */
export const NO_ALU = 'NINGUNA';

/** Pila vacía: SP empieza en la última dirección par de la RAM (configurable). */
export const SP_INITIAL = RAM_LAST_ADDRESS;

/** Estado de los registros y de la memoria de animación tras un micropaso. */
export interface CpuSnapshot {
  pc: number;
  ir: number;
  /** IR en texto simbólico, p. ej. `ADD #5` (§5). */
  irText: string;
  acc: number;
  sw: SwFlags;
  sp: number;
  /** Registros internos, solo para animar (§3). */
  mar: number;
  mdr: number;
  halted: boolean;
}

/** Evento emitido por cada micropaso. */
export interface MicroStepEvent {
  phase: MicroPhase;
  id: MicroStepId;
  /** PC al empezar el micropaso. */
  pcBefore: number;
  activeWires: WireId[];
  activeBuses: BusId[];
  controlSignals: string[];
  aluA: number;
  aluB: number;
  aluOp: string;
  /** Resultado calculado por la ALU en el micropaso (válido cuando la ALU opera). */
  aluResult: number;
  /** Información de la instrucción decodificada para animar flujos. */
  mnemonic: string;
  mode: AddressingMode;
  /** SW antes y después del micropaso (para detectar cambios en E2). */
  swBefore: SwFlags;
  swAfter: SwFlags;
  snapshot: CpuSnapshot;
}

/** Resultado de `run()`. */
export interface CpuRunResult {
  /** Instrucciones ejecutadas (la última puede quedar a medias si hubo fallo). */
  cycles: number;
  halted: boolean;
  fault: CpuFault | null;
}

/** Opciones del constructor. */
export interface CpuOptions {
  readonly memory?: Memory;
  /** SP inicial (por defecto, la última dirección par de la RAM). */
  readonly spInitial?: number;
}

/** CPU de acumulador: PC, IR, ACC, SP, SW y MAR/MDR internos. */
export class Cpu {
  readonly memory: Memory;

  private readonly spInitial: number;

  private pcValue = PROGRAM_START;
  private irValue = 0;
  private accValue = 0;
  private spValue: number;
  private swValue: SwFlags = { z: 0, n: 0, c: 0, v: 0 };
  private haltedValue = false;
  private marValue = 0;
  private mdrValue = 0;

  /** Micropasos que quedan de la instrucción en curso. */
  private plan: MicroStepId[] = [];
  private decoded: Instruction = { opcode: 0, mode: 'implied', operand: 0 };
  private info: OpcodeInfo = OPCODES[0];
  private operandB = 0;
  private effectiveAddress = 0;
  private aluResult = 0;
  private aluOpNow: AluOp | typeof NO_ALU = NO_ALU;
  private aluInputA = 0;
  private aluInputB = 0;
  private controlSignals: string[] = [];
  private activeWires: WireId[] = [];
  private activeBuses: BusId[] = [];

  constructor(options: CpuOptions = {}) {
    this.memory = options.memory ?? new Memory();
    this.spInitial = options.spInitial ?? SP_INITIAL;
    this.spValue = this.spInitial;
  }

  get pc(): number {
    return this.pcValue;
  }

  get ir(): number {
    return this.irValue;
  }

  get acc(): number {
    return this.accValue;
  }

  get sp(): number {
    return this.spValue;
  }

  get sw(): SwFlags {
    return { ...this.swValue };
  }

  get halted(): boolean {
    return this.haltedValue;
  }

  get mar(): number {
    return this.marValue;
  }

  get mdr(): number {
    return this.mdrValue;
  }

  /** Instantánea de los registros. */
  get snapshot(): CpuSnapshot {
    return {
      pc: this.pcValue,
      ir: this.irValue,
      irText: disassemble(this.irValue),
      acc: this.accValue,
      sw: { ...this.swValue },
      sp: this.spValue,
      mar: this.marValue,
      mdr: this.mdrValue,
      halted: this.haltedValue,
    };
  }

  /** Carga un programa y reinicia la CPU (borra la RAM antes de cargar). */
  loadProgram(words: readonly number[], startAddress = PROGRAM_START): void {
    this.memory.clear();
    this.memory.load(words, startAddress);
    this.reset();
  }

  /** Reinicia los registros a su valor inicial. No borra la RAM. */
  reset(): void {
    this.pcValue = PROGRAM_START;
    this.irValue = 0;
    this.accValue = 0;
    this.spValue = this.spInitial;
    this.swValue = { z: 0, n: 0, c: 0, v: 0 };
    this.haltedValue = false;
    this.marValue = 0;
    this.mdrValue = 0;
    this.plan = [];
    this.decoded = { opcode: 0, mode: 'implied', operand: 0 };
    this.info = OPCODES[0];
    this.operandB = 0;
    this.effectiveAddress = 0;
    this.aluResult = 0;
    this.aluOpNow = NO_ALU;
    this.aluInputA = 0;
    this.aluInputB = 0;
    this.controlSignals = [];
    this.activeWires = [];
    this.activeBuses = [];
  }

  /** Ejecuta un micropaso y devuelve su evento. */
  stepMicro(): MicroStepEvent {
    if (this.haltedValue) {
      throw new Error('La CPU está detenida (HLT): no quedan micropasos');
    }
    if (this.plan.length === 0) this.plan = ['F1', 'F2'];

    const next = this.plan.shift();
    if (next === undefined) throw new Error('Estado interno del ciclo inválido');

    const pcBefore = this.pcValue;
    const swBefore = { ...this.swValue };
    this.controlSignals = [];
    this.activeWires = [];
    this.activeBuses = [];

    switch (next) {
      case 'F1':
        this.microFetch1();
        break;
      case 'F2':
        this.microFetch2();
        break;
      case 'D1':
        this.microDecode();
        break;
      case 'E1':
        this.microExecute1();
        break;
      case 'E2':
        this.microExecute2();
        break;
      case 'W1':
        this.microWriteback();
        break;
    }

    return {
      phase: PHASE_OF[next],
      id: next,
      pcBefore,
      activeWires: [...this.activeWires],
      activeBuses: [...this.activeBuses],
      controlSignals: [...this.controlSignals],
      aluA: this.aluInputA,
      aluB: this.aluInputB,
      aluOp: this.aluOpNow,
      aluResult: this.aluResult,
      mnemonic: this.info.mnemonic,
      mode: this.decoded.mode,
      swBefore,
      swAfter: { ...this.swValue },
      snapshot: this.snapshot,
    };
  }

  /** Ejecuta la instrucción en curso hasta el final y devuelve sus eventos. */
  stepInstruction(): MicroStepEvent[] {
    const events: MicroStepEvent[] = [];
    do {
      events.push(this.stepMicro());
    } while (this.plan.length > 0);
    return events;
  }

  /**
   * Ejecuta como mucho `maxCycles` instrucciones, parando en `HLT`.
   * Los fallos no se lanzan: se devuelven en el resultado.
   */
  run(maxCycles: number): CpuRunResult {
    let cycles = 0;
    let fault: CpuFault | null = null;

    while (cycles < maxCycles && !this.haltedValue && fault === null) {
      try {
        this.stepInstruction();
      } catch (error) {
        if (!(error instanceof CpuFault)) throw error;
        fault = error;
      }
      cycles += 1;
    }

    return { cycles, halted: this.haltedValue, fault };
  }

  // ---- Micropasos ----

  private microFetch1(): void {
    this.marValue = this.pcValue;
    this.operandB = 0;
    this.aluOpNow = NO_ALU;
    this.aluInputA = 0;
    this.aluInputB = 0;
    this.aluResult = 0;
    this.controlSignals = ['PC_OUT', 'MAR_LOAD'];
    this.activeWires = ['pc-to-addr', 'addr-line-b', 'addr-line-c', 'bus-addr-out'];
    this.activeBuses = ['address'];
  }

  private microFetch2(): void {
    this.mdrValue = this.memory.read(this.pcValue);
    this.irValue = this.mdrValue;
    this.pcValue = (this.pcValue + WORD_BYTES) & WORD_MASK;
    this.controlSignals = ['MEM_READ', 'MDR_LOAD', 'IR_LOAD', 'PC_INC'];
    this.activeWires = ['bus-data-out', 'data-main-c', 'data-main-b', 'data-to-ir', 'pc-to-inc', 'inc-to-addr'];
    this.activeBuses = ['data'];
    this.plan = ['D1'];
  }

  private microDecode(): void {
    const instruction = decode(this.irValue);
    const info = OPCODES[instruction.opcode];
    const reserved = (this.irValue >> 10) & 1;
    const instructionAddress = (this.pcValue - WORD_BYTES) & WORD_MASK;

    if (reserved !== 0 || !info.modes.includes(instruction.mode)) {
      throw new CpuFault(
        'INVALID_OPCODE',
        `Instrucción inválida en la dirección ${instructionAddress}: ${disassemble(
          this.irValue,
        )}`,
      );
    }

    this.decoded = instruction;
    this.info = info;
    this.operandB = instruction.mode === 'immediate' ? signExtend8(instruction.operand) : 0;
    this.aluInputA = this.accValue;
    this.aluInputB = this.operandB;
    this.controlSignals = ['DECODE'];
    this.activeWires = ['ir-to-cu', 'cu-to-ctrl', 'bus-ctrl-out'];
    this.activeBuses = ['control'];

    if (info.mnemonic === 'HLT') {
      this.haltedValue = true;
      this.controlSignals = ['DECODE', 'HALT'];
    }

    this.plan = this.scheduleFor(info, instruction.mode);
  }

  private microExecute1(): void {
    if (this.info.mnemonic === 'POP') {
      this.assertStackNotEmpty();
      this.marValue = this.spValue;
      this.mdrValue = this.memory.read(this.marValue);
      this.operandB = this.mdrValue;
      this.aluInputA = this.accValue;
      this.aluInputB = this.operandB;
      this.controlSignals = ['MEM_READ', 'MDR_LOAD', 'ALU_B_LOAD'];
      this.activeWires = ['addr-line-b', 'bus-addr-out', 'bus-data-out', 'data-main-c', 'data-to-alu-a'];
      this.activeBuses = ['address', 'data'];
      return;
    }

    const { mode, operand } = this.decoded;
    this.marValue = operand;
    this.effectiveAddress = operand;

    if (mode === 'indirect') {
      // Primera lectura: el puntero guardado en memoria.
      this.mdrValue = this.memory.read(operand);
      this.effectiveAddress = this.mdrValue;
      this.marValue = this.effectiveAddress;
    }

    if (this.info.mnemonic === 'STA') {
      this.controlSignals =
        mode === 'indirect' ? ['MEM_READ', 'MDR_LOAD', 'MAR_LOAD'] : ['MAR_LOAD'];
      this.activeWires =
        mode === 'indirect'
          ? ['ir-to-addr-node', 'addr-line-a', 'addr-line-b', 'bus-addr-out', 'bus-data-out', 'data-main-c']
          : ['ir-to-addr-node', 'addr-line-a', 'addr-line-b', 'bus-addr-out'];
      this.activeBuses = mode === 'indirect' ? ['address', 'data'] : ['address'];
      return;
    }

    // Segunda lectura (modo indirecto) o única (modo directo): el dato.
    this.mdrValue = this.memory.read(this.effectiveAddress);
    this.operandB = this.mdrValue;
    this.aluInputA = this.accValue;
    this.aluInputB = this.operandB;
    this.controlSignals = ['MEM_READ', 'MDR_LOAD', 'ALU_B_LOAD'];
    this.activeWires = [
      'ir-to-addr-node',
      'addr-line-a',
      'addr-line-b',
      'bus-addr-out',
      'bus-data-out',
      'data-main-c',
      'data-to-alu-a',
    ];
    this.activeBuses = ['address', 'data'];
  }

  private microExecute2(): void {
    const op = aluOpFor(this.info.mnemonic);
    this.aluInputA = this.accValue;
    this.aluInputB = this.operandB;
    this.aluOpNow = op;
    if (op === NO_ALU) return;

    const outcome = alu(op, this.accValue, this.operandB);
    this.aluResult = outcome.result;
    this.applyFlags(outcome.flags);
    this.controlSignals = [`ALU_${op}`, 'SW_LOAD'];
    const wires: WireId[] = ['cu-to-alu', 'alu-to-sw'];
    if (this.decoded.mode === 'immediate') {
      wires.push('mux-to-alu-b');
    } else if (op !== 'NOT' && op !== 'NEG' && op !== 'INC' && op !== 'DEC' && op !== 'PASS') {
      // Operando desde memoria/ruta de datos ya cargado en ALU B; para PASS (LDA/POP) también llega por datos.
      wires.push('data-to-alu-a');
    }
    this.activeWires = wires;
    this.activeBuses = [];
  }

  private microWriteback(): void {
    switch (this.info.mnemonic) {
      case 'STA':
        this.memory.write(this.effectiveAddress, this.accValue);
        this.controlSignals = ['MEM_WRITE'];
        this.activeWires = ['data-left-b', 'data-main-b', 'data-main-c', 'bus-data-out', 'addr-line-a', 'addr-line-b', 'bus-addr-out'];
        this.activeBuses = ['data', 'address'];
        return;

      case 'PUSH':
        this.push(this.accValue);
        this.controlSignals = ['SP_DEC', 'MEM_WRITE'];
        this.activeWires = ['data-left-b', 'data-main-b', 'data-main-c', 'bus-data-out', 'addr-line-b', 'bus-addr-out'];
        this.activeBuses = ['data', 'address'];
        return;

      case 'CALL':
        this.push(this.pcValue);
        this.pcValue = this.decoded.operand;
        this.controlSignals = ['SP_DEC', 'MEM_WRITE', 'PC_LOAD'];
        this.activeWires = ['bus-data-out', 'addr-line-b', 'bus-addr-out', 'ir-to-addr-node', 'addr-line-a', 'pc-to-addr'];
        this.activeBuses = ['data', 'address'];
        return;

      case 'RET':
        this.pcValue = this.pop();
        this.controlSignals = ['SP_INC', 'PC_LOAD'];
        this.activeWires = ['addr-line-b', 'bus-addr-out', 'bus-data-out', 'data-main-c', 'pc-to-addr'];
        this.activeBuses = ['data', 'address'];
        return;

      case 'JMP':
      case 'JZ':
      case 'JNZ':
      case 'JN':
      case 'JC':
      case 'JV':
        this.pcValue = this.decoded.operand;
        this.controlSignals = ['PC_LOAD'];
        this.activeWires = ['ir-to-addr-node', 'addr-line-a', 'pc-to-addr'];
        this.activeBuses = [];
        return;

      case 'POP':
        this.accValue = this.aluResult;
        this.spValue += WORD_BYTES;
        this.controlSignals = ['ACC_LOAD', 'SP_INC'];
        this.activeWires = ['alu-to-acc', 'data-to-alu-a'];
        this.activeBuses = [];
        return;

      default:
        // LDA y las operaciones de ALU: el resultado va a ACC.
        this.accValue = this.aluResult;
        this.controlSignals = ['ACC_LOAD'];
        this.activeWires = ['alu-to-acc'];
        this.activeBuses = [];
    }
  }

  // ---- Apoyo ----

  /** Micropasos que siguen a D1 para esta instrucción. */
  private scheduleFor(info: OpcodeInfo, mode: AddressingMode): MicroStepId[] {
    switch (info.mnemonic) {
      case 'NOP':
      case 'HLT':
        return [];
      case 'JZ':
      case 'JNZ':
      case 'JN':
      case 'JC':
      case 'JV':
        return this.branchTaken(info.mnemonic) ? ['W1'] : [];
      case 'JMP':
      case 'CALL':
      case 'RET':
      case 'PUSH':
        return ['W1'];
      case 'POP':
        return ['E1', 'E2', 'W1'];
      case 'STA':
        return ['E1', 'W1'];
      case 'CMP':
        return mode === 'immediate' ? ['E2'] : ['E1', 'E2'];
      default:
        return mode === 'immediate' || mode === 'implied' ? ['E2', 'W1'] : ['E1', 'E2', 'W1'];
    }
  }

  private branchTaken(mnemonic: string): boolean {
    switch (mnemonic) {
      case 'JZ':
        return this.swValue.z === 1;
      case 'JNZ':
        return this.swValue.z === 0;
      case 'JN':
        return this.swValue.n === 1;
      case 'JC':
        return this.swValue.c === 1;
      case 'JV':
        return this.swValue.v === 1;
      default:
        return true;
    }
  }

  /** Aplica solo las banderas que la instrucción declara en la tabla de §3. */
  private applyFlags(computed: SwFlags): void {
    const next: SwFlags = { ...this.swValue };
    for (const flag of this.info.flags as readonly Flag[]) {
      const key = FLAG_KEY[flag];
      next[key] = computed[key];
    }
    this.swValue = next;
  }

  private push(value: number): void {
    if (this.spValue < WORD_BYTES) {
      throw new CpuFault('STACK_OVERFLOW', `Desbordamiento de pila (SP=${this.spValue})`);
    }
    this.spValue -= WORD_BYTES;
    this.memory.write(this.spValue, value);
  }

  private pop(): number {
    this.assertStackNotEmpty();
    const value = this.memory.read(this.spValue);
    this.spValue += WORD_BYTES;
    return value;
  }

  /** Lanza `STACK_UNDERFLOW` si la pila está vacía. */
  private assertStackNotEmpty(): void {
    if (this.spValue >= this.spInitial) {
      throw new CpuFault('STACK_UNDERFLOW', `Pila vacía (SP=${this.spValue})`);
    }
  }
}

/** Operación de ALU que corresponde a un mnemónico (PASS para LDA y POP). */
function aluOpFor(mnemonic: string): AluOp | typeof NO_ALU {
  switch (mnemonic) {
    case 'LDA':
    case 'POP':
      return 'PASS';
    case 'ADD':
    case 'SUB':
    case 'MUL':
    case 'DIV':
    case 'MOD':
    case 'AND':
    case 'OR':
    case 'XOR':
    case 'NOT':
    case 'NEG':
    case 'SHL':
    case 'SHR':
    case 'SAR':
    case 'ROL':
    case 'ROR':
    case 'CMP':
    case 'INC':
    case 'DEC':
      return mnemonic;
    default:
      return NO_ALU;
  }
}
