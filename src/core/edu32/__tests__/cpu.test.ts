import { describe, expect, it } from 'vitest';
import { assemble, type Program } from '../assembler';
import { CPU } from '../cpu';
import { STACK_BASE } from '../isa';

function assembleOk(source: string): Program {
  const result = assemble(source);
  if (!result.ok) {
    throw new Error(
      `Se esperaba ensamblado correcto, pero falló: ${JSON.stringify(
        result.errors,
      )}`,
    );
  }
  return result.program;
}

function cpuFor(source: string): CPU {
  const cpu = new CPU();
  cpu.load(assembleOk(source));
  return cpu;
}

function runSource(source: string, maxSteps?: number): CPU {
  const cpu = cpuFor(source);
  if (maxSteps === undefined) {
    cpu.run();
  } else {
    cpu.run(maxSteps);
  }
  return cpu;
}

function snapshot(cpu: CPU) {
  return {
    registers: cpu.registers,
    pc: cpu.pc,
    sp: cpu.sp,
    ir: cpu.ir,
    flags: cpu.flags,
    phase: cpu.phase,
    status: cpu.status,
    fault: cpu.fault,
    instructionCount: cpu.instructionCount,
  };
}

describe('programas de referencia', () => {
  it('ejecuta el factorial de 5 de ISA.md §11 y deja R2 = 120', () => {
    const cpu = runSource(`
.text
        LI    R1, 5
        LI    R2, 1
loop:   CMPI  R1, 1
        BLE   fin
        MUL   R2, R2, R1
        ADDI  R1, R1, -1
        JMP   loop
fin:    HALT
`);

    expect(cpu.status).toBe('HALTED');
    expect(cpu.getRegister(2)).toBe(120);
    expect(cpu.getRegister(1)).toBe(1);
    expect(cpu.fault).toBeNull();
  });

  it('suma dos registros', () => {
    const cpu = runSource(`
.text
        LI  R1, 7
        LI  R2, 8
        ADD R3, R1, R2
        HALT
`);

    expect(cpu.getRegister(3)).toBe(15);
    expect(cpu.status).toBe('HALTED');
  });

  it('ejecuta un bucle contador', () => {
    const cpu = runSource(`
.text
        LI    R1, 5
        LI    R2, 0
loop:   ADD   R2, R2, R1
        ADDI  R1, R1, -1
        BNE   loop
        HALT
`);

    expect(cpu.getRegister(1)).toBe(0);
    expect(cpu.getRegister(2)).toBe(15);
    expect(cpu.status).toBe('HALTED');
  });

  it('suma un arreglo en .data usando LW', () => {
    const cpu = runSource(`
.data
arr:    .word 3, 7, 1, 9

.text
        LI    R1, arr
        LI    R2, 0
        LI    R3, 0
loop:   LW    R4, [R1]
        ADD   R2, R2, R4
        ADDI  R1, R1, 4
        ADDI  R3, R3, 1
        CMPI  R3, 4
        BNE   loop
        HALT
`);

    expect(cpu.status).toBe('HALTED');
    expect(cpu.getRegister(2)).toBe(20);
    expect(cpu.readWord(0x4000)).toBe(3);
    expect(cpu.readWord(0x4004)).toBe(7);
    expect(cpu.readWord(0x4008)).toBe(1);
    expect(cpu.readWord(0x400c)).toBe(9);
  });
});

describe('pila y subrutinas', () => {
  it('CALL guarda la dirección de retorno y RET restaura SP y PC', () => {
    const cpu = runSource(`
.text
        LI    R1, 5
        CALL  suma
        HALT
suma:   ADDI  R1, R1, 1
        RET
`);

    expect(cpu.status).toBe('HALTED');
    expect(cpu.getRegister(1)).toBe(6);
    expect(cpu.sp).toBe(STACK_BASE);
    expect(cpu.readWord(STACK_BASE - 4)).toBe(0x08);
  });

  it('PUSH y POP conservan el valor y dejan SP en su posición inicial', () => {
    const cpu = runSource(`
.text
        LI   R1, 0x1234
        PUSH R1
        LI   R1, 0
        POP  R2
        HALT
`);

    expect(cpu.status).toBe('HALTED');
    expect(cpu.getRegister(2)).toBe(0x1234);
    expect(cpu.sp).toBe(STACK_BASE);
    expect(cpu.readWord(STACK_BASE - 4)).toBe(0x1234);
  });

  it('durante PUSH el SP baja y durante POP vuelve a subir', () => {
    const cpu = cpuFor(`
.text
        LI   R1, 0x1234
        PUSH R1
        POP  R2
        HALT
`);

    cpu.stepInstruction();
    cpu.stepInstruction();
    expect(cpu.sp).toBe(STACK_BASE - 4);
    cpu.stepInstruction();
    expect(cpu.sp).toBe(STACK_BASE);
    expect(cpu.getRegister(2)).toBe(0x1234);
  });
});

describe('excepciones de la CPU', () => {
  it('DIV_BY_ZERO deja FAULT en el PC de DIV', () => {
    const cpu = runSource(`
.text
        LI  R1, 10
        LI  R2, 0
        DIV R3, R1, R2
        HALT
`);

    expect(cpu.status).toBe('FAULT');
    expect(cpu.fault).toEqual({ code: 'DIV_BY_ZERO', pc: 0x08 });
    expect(cpu.instructionCount).toBe(2);
  });

  it('MISALIGNED_ACCESS al acceder a una dirección no alineada', () => {
    const cpu = runSource(`
.text
        LI R1, 0x4001
        LW R2, [R1]
        HALT
`);

    expect(cpu.status).toBe('FAULT');
    expect(cpu.fault).toEqual({ code: 'MISALIGNED_ACCESS', pc: 0x04 });
  });

  it('MEM_OUT_OF_RANGE al acceder fuera de los 64 KiB', () => {
    const cpu = runSource(`
.text
        LI R1, 0x10000
        LW R2, [R1]
        HALT
`);

    expect(cpu.status).toBe('FAULT');
    expect(cpu.fault).toEqual({ code: 'MEM_OUT_OF_RANGE', pc: 0x04 });
  });

  it('STACK_OVERFLOW al bajar de STACK_LIMIT', () => {
    const cpu = runSource(`
.text
        LI    R1, 8193
loop:   PUSH  R1
        ADDI  R1, R1, -1
        BNE   loop
        HALT
`);

    expect(cpu.status).toBe('FAULT');
    expect(cpu.fault?.code).toBe('STACK_OVERFLOW');
    expect(cpu.fault?.pc).toBe(0x04);
    expect(cpu.sp).toBe(0x8000);
  });

  it('STACK_UNDERFLOW al hacer POP con SP en el tope', () => {
    const cpu = runSource(`
.text
        POP R1
        HALT
`);

    expect(cpu.status).toBe('FAULT');
    expect(cpu.fault).toEqual({ code: 'STACK_UNDERFLOW', pc: 0x00 });
  });

  it('INVALID_OPCODE ante un opcode no asignado', () => {
    const program = assembleOk('HALT');
    program.words[0] = (0x17 << 26) >>> 0;

    const cpu = new CPU();
    cpu.load(program);
    cpu.run();

    expect(cpu.status).toBe('FAULT');
    expect(cpu.fault).toEqual({ code: 'INVALID_OPCODE', pc: 0x00 });
  });

  it('MAX_STEPS_EXCEEDED en un bucle infinito con límite bajo', () => {
    const cpu = runSource(
      `
.text
loop:   JMP loop
`,
      10,
    );

    expect(cpu.status).toBe('FAULT');
    expect(cpu.fault).toEqual({ code: 'MAX_STEPS_EXCEEDED', pc: 0x00 });
    expect(cpu.instructionCount).toBe(10);
  });

  it('una CPU en FAULT no avanza aunque se llame a step()', () => {
    const cpu = runSource(`
.text
        POP R1
        HALT
`);
    const before = snapshot(cpu);

    const trace = cpu.step();

    expect(trace.microOps[0]).toContain('detenida');
    expect(snapshot(cpu)).toEqual(before);
  });

  it('una CPU en HALTED no avanza aunque se llame a step()', () => {
    const cpu = runSource(`
.text
        HALT
`);
    const before = snapshot(cpu);

    const trace = cpu.step();

    expect(trace.microOps[0]).toContain('detenida');
    expect(snapshot(cpu)).toEqual(before);
  });
});

describe('flags', () => {
  it('marca carry y cero en una suma que desborda 32 bits', () => {
    const cpu = runSource(`
.text
        LI    R1, -1
        ADDI  R2, R1, 1
        HALT
`);

    expect(cpu.getRegister(2)).toBe(0);
    expect(cpu.flags).toEqual({ Z: true, N: false, C: true, V: false });
  });

  it('marca overflow con signo', () => {
    const cpu = runSource(`
.text
        LI    R1, 0x7FFFFFFF
        ADDI  R2, R1, 1
        HALT
`);

    expect(cpu.getRegister(2) >>> 0).toBe(0x80000000);
    expect(cpu.flags).toEqual({ Z: false, N: true, C: false, V: true });
  });

  it('en resta, C=1 cuando no hay préstamo', () => {
    const cpu = runSource(`
.text
        LI  R1, 5
        LI  R2, 3
        SUB R3, R1, R2
        HALT
`);

    expect(cpu.getRegister(3)).toBe(2);
    expect(cpu.flags).toEqual({ Z: false, N: false, C: true, V: false });
  });

  it('en resta, C=0 cuando hay préstamo', () => {
    const cpu = runSource(`
.text
        LI  R1, 5
        LI  R2, 3
        SUB R3, R2, R1
        HALT
`);

    expect(cpu.getRegister(3) >>> 0).toBe(0xfffffffe);
    expect(cpu.flags).toEqual({ Z: false, N: true, C: false, V: false });
  });

  it('marca Z cuando el resultado es cero', () => {
    const cpu = runSource(`
.text
        LI  R1, 5
        SUB R2, R1, R1
        HALT
`);

    expect(cpu.getRegister(2)).toBe(0);
    expect(cpu.flags).toEqual({ Z: true, N: false, C: true, V: false });
  });

  it('marca N cuando el bit 31 del resultado es 1', () => {
    const cpu = runSource(`
.text
        LI R1, -1
        HALT
`);

    expect(cpu.getRegister(1) >>> 0).toBe(0xffffffff);
    expect(cpu.flags).toEqual({ Z: false, N: true, C: false, V: false });
  });

  it('las operaciones lógicas conservan C y V', () => {
    const cpu = runSource(`
.text
        LI   R1, 1
        LI   R2, 1
        LI   R3, -1
        ADDI R4, R3, 1
        AND  R5, R1, R2
        HALT
`);

    expect(cpu.getRegister(5)).toBe(1);
    expect(cpu.flags).toEqual({ Z: false, N: false, C: true, V: false });
  });
});

describe('registro R0', () => {
  it('ignora las escrituras y permanece siempre a 0', () => {
    const cpu = runSource(`
.text
        ADDI R0, R0, 5
        HALT
`);

    expect(cpu.getRegister(0)).toBe(0);
    expect(cpu.registers[0]).toBe(0);
  });
});

describe('trazas por fase', () => {
  it('step() cuatro veces equivale a stepInstruction()', () => {
    const source = `
.text
        LI  R1, 5
        LI  R2, 3
        ADD R3, R1, R2
        HALT
`;
    const withInstruction = cpuFor(source);
    const withPhases = cpuFor(source);

    const instructionTraces = [
      ...withInstruction.stepInstruction(),
      ...withInstruction.stepInstruction(),
      ...withInstruction.stepInstruction(),
    ];
    const phaseTraces = [];
    for (let index = 0; index < 12; index += 1) {
      phaseTraces.push(withPhases.step());
    }

    expect(phaseTraces).toEqual(instructionTraces);
    expect(snapshot(withPhases)).toEqual(snapshot(withInstruction));
  });

  it('FETCH produce microoperaciones de MAR, MDR, IR y PC', () => {
    const cpu = cpuFor(`
.text
        LI R1, 3
        HALT
`);

    const [fetch] = cpu.stepInstruction();

    expect(fetch?.phase).toBe('FETCH');
    const text = fetch?.microOps.join(' ') ?? '';
    expect(text).toContain('MAR');
    expect(text).toContain('MDR');
    expect(text).toContain('IR');
    expect(text).toContain('PC');
  });

  it('DECODE trae decoded y control', () => {
    const cpu = cpuFor(`
.text
        LI  R1, 3
        LI  R2, 4
        ADD R3, R1, R2
        HALT
`);
    cpu.stepInstruction();
    cpu.stepInstruction();

    const [, decode] = cpu.stepInstruction();

    expect(decode?.decoded).toMatchObject({
      mnemonic: 'ADD',
      fmt: 'R',
      rd: 3,
      rs1: 1,
      rs2: 2,
    });
    expect(decode?.control).toMatchObject({
      RegWrite: true,
      ALUSrc: false,
      ALUOp: 'ADD',
      FlagsWrite: true,
    });
  });

  it('EXECUTE trae ALU y WRITEBACK trae regWrites en ADD', () => {
    const cpu = cpuFor(`
.text
        LI  R1, 3
        LI  R2, 4
        ADD R3, R1, R2
        HALT
`);
    cpu.stepInstruction();
    cpu.stepInstruction();

    const [, , execute, writeback] = cpu.stepInstruction();

    expect(execute?.alu).toMatchObject({
      op: 'ADD',
      a: 3,
      b: 4,
      result: 7,
    });
    expect(execute?.alu?.flags).toEqual({
      Z: false,
      N: false,
      C: false,
      V: false,
    });
    expect(writeback?.regWrites).toEqual([
      { reg: 'R3', old: 0, new: 7 },
    ]);
    expect(cpu.getRegister(3)).toBe(7);
  });

  it('LW y SW incluyen memAccess en EXECUTE', () => {
    const lw = cpuFor(`
.data
dato:   .word 42
.text
        LI R1, 0x4000
        LW R2, [R1]
        HALT
`);
    lw.stepInstruction();
    const [, , lwExecute] = lw.stepInstruction();
    expect(lwExecute?.memAccess).toEqual({
      kind: 'R',
      addr: 0x4000,
      value: 42,
    });

    const sw = cpuFor(`
.text
        LI R1, 0x4000
        LI R2, 99
        SW R2, [R1]
        HALT
`);
    sw.stepInstruction();
    sw.stepInstruction();
    const [, , swExecute] = sw.stepInstruction();
    expect(swExecute?.memAccess).toEqual({
      kind: 'W',
      addr: 0x4000,
      value: 99,
    });
    expect(sw.readWord(0x4000)).toBe(99);
  });
});

describe('reset', () => {
  it('vuelve al estado recién cargado del mismo programa', () => {
    const source = `
.text
        LI  R1, 5
        ADDI R1, R1, 1
        HALT
`;
    const cpu = cpuFor(source);
    cpu.run();
    expect(cpu.getRegister(1)).toBe(6);

    cpu.reset();

    expect(cpu.registers).toEqual(Array(16).fill(0));
    expect(cpu.pc).toBe(0x0000);
    expect(cpu.sp).toBe(STACK_BASE);
    expect(cpu.ir).toBe(0);
    expect(cpu.flags).toEqual({ Z: false, N: false, C: false, V: false });
    expect(cpu.phase).toBe('FETCH');
    expect(cpu.status).toBe('RUNNING');
    expect(cpu.fault).toBeNull();
    expect(cpu.instructionCount).toBe(0);

    cpu.run();
    expect(cpu.getRegister(1)).toBe(6);
  });
});
