import { compileCircuit, type Circuit } from './circuit';
import type { CpuFlags } from './cpu';
import { FLAG_ORDER, instructionByMnemonic } from './isa';
import { fullAdderEvaluator } from './referenceCircuits';

export const aluOperations = [
  'ADD', 'ADDI', 'SUB', 'CMP', 'CMPI', 'AND', 'ANDI', 'OR', 'ORI', 'XOR', 'NOT',
  'SHL', 'SHLI', 'SHR', 'SHRI', 'SAR', 'MUL', 'DIV', 'MOD', 'MOV', 'LUI', 'LW', 'SW',
] as const;
export type AluOperation = typeof aluOperations[number];
export type AluLane = 'Suma / resta' | 'Lógica' | 'Desplazamiento' | 'Producto' | 'División' | 'Transferencia';
export const aluLanes: readonly AluLane[] = ['Suma / resta', 'Lógica', 'Desplazamiento', 'Producto', 'División', 'Transferencia'];
type Logic = 'AND' | 'OR' | 'XOR' | 'NOT';

export type AluCell =
  | { kind: 'adder'; a: number; b: number; carries: readonly number[] }
  | { kind: 'logic'; gate: Logic; a: number; b: number }
  | { kind: 'mux'; a: number; b: number; select: number }
  | { kind: 'wire'; value: number };

export interface AluStage {
  readonly title: string;
  readonly value?: number;
  readonly auxiliary?: { label: string; value: number };
  readonly cell?: AluCell;
  readonly computedBits?: number;
  readonly flags?: CpuFlags;
}

export type AluEvaluation =
  | { readonly fault: 'DIV_BY_ZERO'; readonly stages: readonly AluStage[] }
  | { readonly result: number; readonly flags: CpuFlags; readonly lane: AluLane; readonly stages: readonly AluStage[] };

export function aluOperandWidths(operation: AluOperation) {
  const spec = instructionByMnemonic(operation)!;
  const usesA = spec.operands.some(({ kind }) => kind === 'rs1' || kind === 'mem');
  const usesB = spec.operands.some(({ kind }) => kind === 'rs2' || kind === 'imm' || kind === 'mem');
  return { a: usesA ? 32 : null, b: usesB ? (operation === 'SHLI' || operation === 'SHRI' ? 5 : spec.format === 'I' ? 18 : 32) : null };
}

export function acceptsAluWord(operation: AluOperation, port: 'a' | 'b', value: number) {
  const width = aluOperandWidths(operation)[port];
  if (width === null) return value === 0;
  if (!Number.isInteger(value) || value < 0 || value > 0xffffffff) return false;
  if (width === 32) return true;
  const immediate = instructionByMnemonic(operation)!.immediate;
  return immediate === 'unsigned' || width === 5
    ? value < 2 ** width
    : (value | 0) >= -(2 ** (width - 1)) && (value | 0) < 2 ** (width - 1);
}

export function aluGateCircuit(kind: Logic | 'MUX', width: number): Circuit {
  const inputs = kind === 'NOT' ? { A: width } : kind === 'MUX' ? { A: width, B: width, Sel: 1 } : { A: width, B: width };
  const pins = { a: { port: 'A' }, ...(kind !== 'NOT' && { b: { port: 'B' } }), ...(kind === 'MUX' && { select: { port: 'Sel' } }) };
  return {
    inputs: Object.fromEntries(Object.entries(inputs)),
    nodes: [{ id: 'puerta', kind, width, inputs: pins }],
    outputs: { Resultado: { width, source: { node: 'puerta', port: 'out' } } },
  };
}

const gates = Object.fromEntries((['AND', 'OR', 'XOR', 'NOT', 'MUX'] as const).map((kind) =>
  [kind, compileCircuit(aluGateCircuit(kind, 32))],
));

function gate(kind: Logic | 'MUX', a: number, b = 0, select = 0) {
  return gates[kind].evaluate({ A: a, B: b, Sel: select }).outputs.Resultado;
}

const adderTable = Array.from({ length: 8 }, (_, index) =>
  fullAdderEvaluator.evaluate({ A: (index >>> 2) & 1, B: (index >>> 1) & 1, Cin: index & 1 }).outputs,
);
const bit = (word: number, index: number) => (word >>> index) & 1;

function addWord(a: number, b: number, cin = 0) {
  const carries = [cin];
  const partials: number[] = [];
  let result = 0;
  for (let index = 0; index < 32; index += 1) {
    const { Sum, Cout } = adderTable[bit(a, index) * 4 + bit(b, index) * 2 + carries[index]];
    result = (result | (Sum << index)) >>> 0;
    partials.push(result);
    carries.push(Cout);
  }
  const cell: AluCell = { kind: 'adder', a, b, carries };
  return { result, cell, partials, carry: carries[32] === 1, overflow: carries[31] !== carries[32] };
}

function negate(word: number) {
  return addWord(0, ~word >>> 0, 1).result;
}

function shifted(word: number, count: number, operation: 'SHL' | 'SHR' | 'SAR') {
  if (operation === 'SHL') return (word << count) >>> 0;
  return operation === 'SHR' ? word >>> count : ((word | 0) >> count) >>> 0;
}

function shiftWord(a: number, count: number, operation: 'SHL' | 'SHR' | 'SAR', stages: AluStage[]) {
  let value = a;
  for (let index = 0; index < 5; index += 1) {
    const distance = 1 << index;
    const candidate = shifted(value, distance, operation);
    const select = bit(count, index);
    const cell: AluCell = { kind: 'mux', a: value, b: candidate, select };
    value = gate('MUX', value, candidate, select);
    stages.push({ title: `MUX de ${distance} posición(es) · selector ${select}`, value, cell });
  }
  return value;
}

function multiply(a: number, b: number, stages: AluStage[]) {
  let total = 0;
  for (let index = 0; index < 32; index += 1) {
    // Cada fila es A enmascarado por un bit de B y cableado con su desplazamiento.
    const row = ((a & -bit(b, index)) << index) >>> 0;
    const { result, cell } = addWord(total, row);
    total = result;
    stages.push({ title: `Producto parcial del bit ${index} de B`, value: total, auxiliary: { label: 'Fila sumada', value: row }, cell });
  }
  return total;
}

function divide(a: number, b: number, operation: 'DIV' | 'MOD', stages: AluStage[]) {
  const absA = bit(a, 31) ? negate(a) : a;
  const absB = bit(b, 31) ? negate(b) : b;
  let remainder = 0;
  let quotient = 0;
  for (let index = 31; index >= 0; index -= 1) {
    const shiftedRemainder = ((remainder << 1) | bit(absA, index)) >>> 0;
    const trial = addWord(shiftedRemainder, ~absB >>> 0, 1);
    remainder = trial.carry ? trial.result : shiftedRemainder;
    quotient = (quotient | (Number(trial.carry) << index)) >>> 0;
    stages.push({
      title: `Bit ${index} del cociente · ${trial.carry ? 'resta aceptada' : 'resto restaurado'}`,
      value: quotient, auxiliary: { label: 'Resto provisional', value: remainder }, cell: trial.cell,
    });
  }
  const magnitude = operation === 'DIV' ? quotient : remainder;
  const negative = operation === 'DIV' ? bit(a ^ b, 31) : bit(a, 31);
  const result = negative ? negate(magnitude) : magnitude;
  stages.push({ title: 'Elección de cociente o resto y ajuste de signo', value: result });
  return result;
}

export function evaluateAlu(operation: AluOperation, a: number, b: number, previous: CpuFlags): AluEvaluation {
  const stages: AluStage[] = [{ title: 'Operandos de entrada' }];
  let candidate: number;
  let lane: AluLane;
  let carry = false;
  let overflow = false;

  switch (operation) {
    case 'ADD': case 'ADDI': case 'LW': case 'SW': case 'SUB': case 'CMP': case 'CMPI': {
      lane = 'Suma / resta';
      const subtract = operation === 'SUB' || operation === 'CMP' || operation === 'CMPI';
      const effectiveB = subtract ? gate('NOT', b) : b;
      if (subtract) stages.push({ title: 'Complemento de B y Cin inicial = 1', auxiliary: { label: 'B invertido', value: effectiveB } });
      const sum = addWord(a, effectiveB, Number(subtract));
      sum.partials.forEach((value, index) => stages.push({
        title: `Propagación de acarreo · bit ${index}`, value, cell: sum.cell, computedBits: index + 1,
      }));
      ({ result: candidate, carry, overflow } = sum);
      break;
    }
    case 'AND': case 'ANDI': case 'OR': case 'ORI': case 'XOR': case 'NOT': {
      lane = 'Lógica';
      const kind = operation === 'ANDI' ? 'AND' : operation === 'ORI' ? 'OR' : operation;
      candidate = gate(kind, a, b);
      stages.push({ title: `Puertas ${kind} en paralelo`, value: candidate, cell: { kind: 'logic', gate: kind, a, b } });
      break;
    }
    case 'SHL': case 'SHLI': case 'SHR': case 'SHRI': case 'SAR':
      lane = 'Desplazamiento';
      candidate = shiftWord(a, b & 31, operation === 'SHLI' ? 'SHL' : operation === 'SHRI' ? 'SHR' : operation, stages);
      break;
    case 'MUL':
      lane = 'Producto';
      candidate = multiply(a, b, stages);
      break;
    case 'DIV': case 'MOD':
      if (b === 0) return { fault: 'DIV_BY_ZERO', stages: [...stages, { title: 'Divisor cero · resultado no disponible' }] };
      lane = 'División';
      candidate = divide(a, b, operation, stages);
      break;
    case 'MOV': case 'LUI':
      lane = 'Transferencia';
      candidate = operation === 'MOV' ? a : (b << 14) >>> 0;
      stages.push({ title: operation === 'MOV' ? 'Cableado directo de A' : 'Cableado de B en los bits 31 a 14', value: candidate, cell: { kind: 'wire', value: candidate } });
      break;
  }

  // Cascada de MUX de palabra. Solo la rama decodificada aporta una salida.
  const result = aluLanes.reduce((selected, candidateLane) =>
    gate('MUX', selected, candidateLane === lane ? candidate : 0, Number(candidateLane === lane)), 0);
  stages.push({ title: `Selector de resultado · ${lane}`, value: result, cell: { kind: 'mux', a: 0, b: candidate, select: 1 } });
  const flags = { ...previous };
  const produced: CpuFlags = { Z: result === 0, N: bit(result, 31) === 1, C: carry, V: overflow };
  const enabled = instructionByMnemonic(operation)!.flags;
  for (const flag of FLAG_ORDER) if (enabled.includes(flag)) flags[flag] = produced[flag];
  stages.push({ title: 'Generación y habilitación de banderas', value: result, flags });
  return { result, flags, lane, stages };
}
