import { describe, expect, it } from 'vitest';
import { assemble, type Program } from '../src/core/assembler';
import { Cpu, SP_INITIAL, type CpuRunResult, type MicroStepId } from '../src/core/cpu';
import { CpuFault } from '../src/core/fault';
import { encode } from '../src/core/isa';
import { Memory, RAM_LAST_ADDRESS, RAM_WORDS } from '../src/core/memory';
import bucleContador from '../src/examples/bucle-contador.asm?raw';
import factorial5 from '../src/examples/factorial-5.asm?raw';
import sumaArreglo from '../src/examples/suma-arreglo.asm?raw';
import sumaSimple from '../src/examples/suma-simple.asm?raw';

function assembled(source: string): Program {
  const result = assemble(source);
  if (Array.isArray(result)) throw new Error(`no ensambla: ${JSON.stringify(result)}`);
  return result;
}

/** CPU con un programa ensamblado cargado. */
function cpuWith(source: string): { cpu: Cpu; program: Program } {
  const program = assembled(source);
  const cpu = new Cpu();
  cpu.loadProgram(program.words);
  return { cpu, program };
}

/** CPU con palabras ya codificadas (para probar palabras inválidas). */
function cpuWithWords(words: readonly number[]): Cpu {
  const cpu = new Cpu();
  cpu.loadProgram(words);
  return cpu;
}

/** Micropasos de una instrucción. */
function microIds(cpu: Cpu): MicroStepId[] {
  return cpu.stepInstruction().map((event) => event.id);
}

/** Ejecuta un programa completo. */
function runProgram(
  source: string,
  maxCycles = 1000,
): { cpu: Cpu; program: Program; result: CpuRunResult } {
  const { cpu, program } = cpuWith(source);
  const result = cpu.run(maxCycles);
  return { cpu, program, result };
}

/** Captura el CpuFault que lanza una función. */
function faultOf(action: () => void): CpuFault {
  try {
    action();
  } catch (error) {
    if (error instanceof CpuFault) return error;
    throw error;
  }
  throw new Error('se esperaba un CpuFault');
}

describe('memory: RAM de 128 palabras', () => {
  it('empieza a cero y tiene 128 palabras', () => {
    const memory = new Memory();

    expect(RAM_WORDS).toBe(128);
    expect(RAM_LAST_ADDRESS).toBe(254);
    expect(memory.words).toHaveLength(128);
    expect(memory.read(0)).toBe(0);
    expect(memory.read(254)).toBe(0);
  });

  it('lee y escribe palabras en direcciones pares, recortando a 16 bits', () => {
    const memory = new Memory();
    memory.write(2, 0x12345);

    expect(memory.read(2)).toBe(0x2345);
    memory.clear();
    expect(memory.read(2)).toBe(0);
  });

  it('carga palabras consecutivas', () => {
    const memory = new Memory();
    memory.load([0xaaaa, 0xbbbb, 0xcccc]);

    expect(memory.read(0)).toBe(0xaaaa);
    expect(memory.read(2)).toBe(0xbbbb);
    expect(memory.read(4)).toBe(0xcccc);
  });

  it('lanza ADDRESS_MISALIGNED en direcciones impares', () => {
    const memory = new Memory();

    expect(faultOf(() => memory.read(3)).code).toBe('ADDRESS_MISALIGNED');
    expect(faultOf(() => memory.write(1, 0)).code).toBe('ADDRESS_MISALIGNED');
  });

  it('lanza ADDRESS_OUT_OF_RANGE fuera de la RAM', () => {
    const memory = new Memory();

    expect(faultOf(() => memory.read(256)).code).toBe('ADDRESS_OUT_OF_RANGE');
    expect(faultOf(() => memory.read(-2)).code).toBe('ADDRESS_OUT_OF_RANGE');
    expect(faultOf(() => memory.write(255, 1)).code).toBe('ADDRESS_OUT_OF_RANGE');
  });
});

describe('cpu: ciclo de micropasos (§4)', () => {
  it('arranca con PC=0, ACC=0, SW=0 y SP en la última dirección par', () => {
    const cpu = new Cpu();

    expect(cpu.pc).toBe(0);
    expect(cpu.acc).toBe(0);
    expect(cpu.sp).toBe(SP_INITIAL);
    expect(cpu.sp).toBe(254);
    expect(cpu.sw).toEqual({ z: 0, n: 0, c: 0, v: 0 });
    expect(cpu.halted).toBe(false);
  });

  it('LDA #5 usa F1 F2 D1 E2 W1 y deja ACC=5', () => {
    const { cpu } = cpuWith('LDA #5');
    const events = cpu.stepInstruction();

    expect(events.map((event) => event.id)).toEqual(['F1', 'F2', 'D1', 'E2', 'W1']);
    expect(events.map((event) => event.phase)).toEqual([
      'FETCH',
      'FETCH',
      'DECODE',
      'EXECUTE',
      'WRITEBACK',
    ]);
    expect(cpu.acc).toBe(5);
    expect(cpu.pc).toBe(2);
    expect(cpu.sw).toEqual({ z: 0, n: 0, c: 0, v: 0 });
  });

  it('F1 saca el PC y F2 carga el IR y suma 2 al PC', () => {
    const { cpu } = cpuWith('LDA #5\nHLT');
    const [f1, f2] = cpu.stepInstruction();

    expect(f1!.pcBefore).toBe(0);
    expect(f2!.pcBefore).toBe(0);
    expect(f1!.activeBuses).toEqual(['address']);
    expect(f1!.controlSignals).toContain('PC_OUT');
    expect(f2!.controlSignals).toContain('MEM_READ');
    expect(f2!.snapshot.pc).toBe(2);
    expect(f2!.snapshot.irText).toBe('LDA #5');
  });

  it('stepMicro da un micropaso cada vez', () => {
    const { cpu } = cpuWith('LDA #5');

    expect(cpu.stepMicro().id).toBe('F1');
    expect(cpu.stepMicro().id).toBe('F2');
    expect(cpu.pc).toBe(2);
    expect(cpu.stepMicro().id).toBe('D1');
    expect(cpu.acc).toBe(0);
    expect(cpu.stepMicro().id).toBe('E2');
    expect(cpu.stepMicro().id).toBe('W1');
    expect(cpu.acc).toBe(5);
  });

  it('NOP y HLT solo hacen F1 F2 D1', () => {
    const { cpu } = cpuWith('NOP\nNOP');

    expect(microIds(cpu)).toEqual(['F1', 'F2', 'D1']);
    expect(microIds(cpu)).toEqual(['F1', 'F2', 'D1']);
  });

  it('HLT detiene la CPU y no admite más micropasos', () => {
    const { cpu } = cpuWith('NOP\nHLT');

    expect(microIds(cpu)).toEqual(['F1', 'F2', 'D1']);
    expect(microIds(cpu)).toEqual(['F1', 'F2', 'D1']);
    expect(cpu.halted).toBe(true);
    expect(() => cpu.stepMicro()).toThrow(Error);
  });

  it('los modos directo e indirecto añaden E1 y el inmediato no', () => {
    expect(microIds(cpuWith('LDA 4').cpu)).toEqual(['F1', 'F2', 'D1', 'E1', 'E2', 'W1']);
    expect(microIds(cpuWith('LDA [4]').cpu)).toEqual(['F1', 'F2', 'D1', 'E1', 'E2', 'W1']);
    expect(microIds(cpuWith('LDA #4').cpu)).toEqual(['F1', 'F2', 'D1', 'E2', 'W1']);
    expect(microIds(cpuWith('NOT').cpu)).toEqual(['F1', 'F2', 'D1', 'E2', 'W1']);
  });

  it('STA escribe en memoria y CMP no toca ACC ni tiene W1', () => {
    const { cpu } = cpuWith('LDA #7\nSTA 200\nCMP #7\nHLT');

    expect(microIds(cpu)).toEqual(['F1', 'F2', 'D1', 'E2', 'W1']);
    expect(microIds(cpu)).toEqual(['F1', 'F2', 'D1', 'E1', 'W1']);
    expect(cpu.memory.read(200)).toBe(7);

    const cmp = cpu.stepInstruction();
    expect(cmp.map((event) => event.id)).toEqual(['F1', 'F2', 'D1', 'E2']);
    expect(cpu.acc).toBe(7);
    expect(cpu.sw.z).toBe(1);
  });

  it('los saltos solo hacen W1 si saltan', () => {
    const tomado = cpuWith('LDA #0\nJZ fin\nNOP\nfin: HLT');
    expect(microIds(tomado.cpu)).toEqual(['F1', 'F2', 'D1', 'E2', 'W1']);
    expect(microIds(tomado.cpu)).toEqual(['F1', 'F2', 'D1', 'W1']);
    expect(tomado.cpu.pc).toBe(6);

    const noTomado = cpuWith('LDA #1\nJZ fin\nNOP\nfin: HLT');
    expect(microIds(noTomado.cpu)).toEqual(['F1', 'F2', 'D1', 'E2', 'W1']);
    expect(microIds(noTomado.cpu)).toEqual(['F1', 'F2', 'D1']);
    expect(noTomado.cpu.pc).toBe(4);
  });

  it('JMP, CALL, RET, PUSH y POP tienen sus micropasos', () => {
    expect(microIds(cpuWith('JMP 4').cpu)).toEqual(['F1', 'F2', 'D1', 'W1']);
    const call = cpuWith('CALL 4\nHLT\nRET');
    expect(microIds(call.cpu)).toEqual(['F1', 'F2', 'D1', 'W1']);
    expect(microIds(call.cpu)).toEqual(['F1', 'F2', 'D1', 'W1']); // RET
    expect(microIds(cpuWith('PUSH').cpu)).toEqual(['F1', 'F2', 'D1', 'W1']);
    expect(microIds(cpuWith('LDA #1\nPUSH\nPOP').cpu)).toEqual(['F1', 'F2', 'D1', 'E2', 'W1']);
  });

  it('el evento lleva las señales, buses y cables del micropaso', () => {
    const { cpu } = cpuWith('ADD #5');
    const events = cpu.stepInstruction();
    const execute = events.find((event) => event.id === 'E2');
    const writeback = events.find((event) => event.id === 'W1');

    expect(execute!.controlSignals).toContain('ALU_ADD');
    expect(execute!.controlSignals).toContain('SW_LOAD');
    expect(execute!.aluOp).toBe('ADD');
    expect(execute!.aluA).toBe(0);
    expect(execute!.aluB).toBe(5);
    expect(execute!.aluResult).toBe(5);
    expect(execute!.activeWires.length).toBeGreaterThan(0);
    expect(events[0]!.aluOp).toBe('NINGUNA');
    expect(writeback!.controlSignals).toContain('ACC_LOAD');
    expect(events.map((event) => event.snapshot.acc)).toEqual([0, 0, 0, 0, 5]);
  });

  it('el snapshot refleja registros, banderas y texto del IR', () => {
    const { cpu } = cpuWith('LDA #-1\nADD #1');
    cpu.stepInstruction();
    cpu.stepInstruction();

    const snapshot = cpu.snapshot;
    expect(snapshot.acc).toBe(0);
    expect(snapshot.sw).toEqual({ z: 1, n: 0, c: 1, v: 0 });
    expect(snapshot.irText).toBe('ADD #1');
    expect(snapshot.pc).toBe(4);
    expect(snapshot.mar).toBe(2);
    expect(snapshot.halted).toBe(false);
  });

  it('run() ejecuta instrucciones hasta HLT', () => {
    const { cpu, result } = runProgram('LDA #1\nADD #2\nHLT');

    expect(result.fault).toBeNull();
    expect(result.halted).toBe(true);
    expect(result.cycles).toBe(3);
    expect(cpu.acc).toBe(3);
  });

  it('run() se detiene en maxCycles si el programa no termina', () => {
    const { cpu, result } = runProgram('bucle: JMP bucle', 10);

    expect(result.fault).toBeNull();
    expect(result.halted).toBe(false);
    expect(result.cycles).toBe(10);
    expect(cpu.pc).toBe(0);
  });

  it('reset() vuelve a los valores iniciales sin borrar la RAM', () => {
    const { cpu } = cpuWith('LDA #9');
    cpu.stepInstruction();
    cpu.reset();

    expect(cpu.pc).toBe(0);
    expect(cpu.acc).toBe(0);
    expect(cpu.sp).toBe(SP_INITIAL);
    expect(cpu.sw).toEqual({ z: 0, n: 0, c: 0, v: 0 });
    expect(cpu.memory.read(0)).not.toBe(0);
  });
});

describe('cpu: pila (PUSH, POP, CALL, RET)', () => {
  it('PUSH y POP usan la pila y dejan el SP como estaba', () => {
    const { cpu, result } = runProgram('LDA #7\nPUSH\nLDA #0\nPOP\nHLT');

    expect(result.fault).toBeNull();
    expect(cpu.acc).toBe(7);
    expect(cpu.sp).toBe(SP_INITIAL);
    expect(cpu.memory.read(SP_INITIAL - 2)).toBe(7);
  });

  it('CALL apila la dirección de retorno y RET la recupera', () => {
    const { cpu, program } = cpuWith('CALL sub\nHLT\nsub: LDA #9\nRET');

    expect(microIds(cpu)).toEqual(['F1', 'F2', 'D1', 'W1']); // CALL
    expect(cpu.pc).toBe(program.labels['sub']);
    expect(cpu.sp).toBe(SP_INITIAL - 2);
    expect(cpu.memory.read(SP_INITIAL - 2)).toBe(2);

    expect(microIds(cpu)).toEqual(['F1', 'F2', 'D1', 'E2', 'W1']); // LDA #9
    expect(cpu.acc).toBe(9);

    expect(microIds(cpu)).toEqual(['F1', 'F2', 'D1', 'W1']); // RET
    expect(cpu.pc).toBe(2);
    expect(cpu.sp).toBe(SP_INITIAL);
  });

  it('CALL y RET anidados vuelven en el orden correcto', () => {
    const source = [
      'CALL a',
      'HLT',
      'a: LDA #1',
      'CALL b',
      'ADD #10',
      'RET',
      'b: ADD #100',
      'RET',
    ].join('\n');
    const { cpu, result } = runProgram(source);

    expect(result.fault).toBeNull();
    expect(cpu.acc).toBe(111);
    expect(cpu.sp).toBe(SP_INITIAL);
  });

  it('PUSH más allá del fondo de la pila da STACK_OVERFLOW', () => {
    // Con una pila de una sola palabra, la segunda PUSH desborda.
    const cpu = new Cpu({ spInitial: 2 });
    cpu.loadProgram(assembled('PUSH\nPUSH').words);

    cpu.stepInstruction();
    expect(cpu.sp).toBe(0);
    expect(faultOf(() => cpu.stepInstruction()).code).toBe('STACK_OVERFLOW');
  });

  it('RET con la pila vacía da STACK_UNDERFLOW', () => {
    const { result } = runProgram('RET', 5);

    expect(result.fault?.code).toBe('STACK_UNDERFLOW');
  });

  it('POP con la pila vacía da STACK_UNDERFLOW', () => {
    const { result } = runProgram('POP', 5);

    expect(result.fault?.code).toBe('STACK_UNDERFLOW');
  });
});

describe('cpu: errores de ejecución (§3)', () => {
  it('DIV #0 lanza DIV_BY_ZERO', () => {
    const { result } = runProgram('LDA #10\nDIV #0\nHLT');

    expect(result.fault?.code).toBe('DIV_BY_ZERO');
  });

  it('MOD #0 lanza DIV_BY_ZERO', () => {
    const { result } = runProgram('LDA #10\nMOD #0\nHLT');

    expect(result.fault?.code).toBe('DIV_BY_ZERO');
  });

  it('una palabra con el bit reservado a 1 es INVALID_OPCODE', () => {
    const cpu = cpuWithWords([0x0400]);

    expect(faultOf(() => cpu.stepInstruction()).code).toBe('INVALID_OPCODE');
  });

  it('un modo no admitido por el opcode es INVALID_OPCODE', () => {
    const cpu = cpuWithWords([encode({ opcode: 0, mode: 'direct', operand: 0 })]);

    expect(faultOf(() => cpu.stepInstruction()).code).toBe('INVALID_OPCODE');
  });

  it('acceder a una dirección impar da ADDRESS_MISALIGNED', () => {
    const { result } = runProgram('LDA 3\nHLT');

    expect(result.fault?.code).toBe('ADDRESS_MISALIGNED');
  });

  it('acceder fuera de la RAM da ADDRESS_OUT_OF_RANGE', () => {
    const { result } = runProgram('LDA 255\nHLT');

    expect(result.fault?.code).toBe('ADDRESS_OUT_OF_RANGE');
  });
});

describe('cpu: programas del capítulo 5', () => {
  it('suma simple: 5 + 3 = 8 y lo guarda en memoria', () => {
    const { cpu, program, result } = runProgram(sumaSimple);

    expect(result.fault).toBeNull();
    expect(result.halted).toBe(true);
    expect(cpu.acc).toBe(8);
    expect(cpu.memory.read(program.labels['resultado'])).toBe(8);
  });

  it('bucle contador: cuenta de 0 a 10', () => {
    const { cpu, program, result } = runProgram(bucleContador);

    expect(result.fault).toBeNull();
    expect(result.halted).toBe(true);
    expect(cpu.acc).toBe(10);
    expect(cpu.memory.read(program.labels['cont'])).toBe(10);
  });

  it('factorial de 5 = 120', () => {
    const { cpu, program, result } = runProgram(factorial5);

    expect(result.fault).toBeNull();
    expect(result.halted).toBe(true);
    expect(cpu.acc).toBe(120);
    expect(cpu.memory.read(program.labels['res'])).toBe(120);
    expect(cpu.memory.read(program.labels['n'])).toBe(0);
  });

  it('suma de un arreglo [3, 5, 7, 9] = 24', () => {
    const { cpu, program, result } = runProgram(sumaArreglo);

    expect(result.fault).toBeNull();
    expect(result.halted).toBe(true);
    expect(cpu.acc).toBe(24);
    expect(cpu.memory.read(program.labels['suma'])).toBe(24);
    expect(cpu.memory.read(program.labels['cont'])).toBe(0);
  });
});
