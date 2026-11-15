import { describe, expect, it } from 'vitest';
import {
  CODE_END,
  CODE_START,
  CONTROL_BY_MNEMONIC,
  DATA_END,
  DATA_START,
  IMM18_MAX,
  IMM18_MIN,
  IMM18_UNSIGNED_MAX,
  INSTRUCTIONS,
  INSTRUCTION_LIST,
  MAX_CODE_WORDS,
  MAX_DATA_BYTES,
  MEM_SIZE,
  OFFSET26_MAX,
  OFFSET26_MIN,
  PSEUDO_INSTRUCTIONS,
  SP_INITIAL,
  STACK_BASE,
  STACK_LIMIT,
  WORD_SIZE,
  controlSignalsFor,
  decode,
  encodeI,
  encodeJ,
  encodeR,
  instructionByMnemonic,
  instructionByOpcode,
  pseudoInstructionByMnemonic,
  signExtend,
} from '../isa';

describe('constantes de memoria', () => {
  it('describen el mapa de memoria de la ISA', () => {
    expect(MEM_SIZE).toBe(0x10000);
    expect(CODE_START).toBe(0x0000);
    expect(CODE_END).toBe(0x3fff);
    expect(DATA_START).toBe(0x4000);
    expect(DATA_END).toBe(0x7fff);
    expect(STACK_BASE).toBe(0x10000);
    expect(STACK_LIMIT).toBe(0x8000);
    expect(SP_INITIAL).toBe(0x10000);
    expect(WORD_SIZE).toBe(4);
    expect(MAX_CODE_WORDS).toBe(4096);
    expect(MAX_DATA_BYTES).toBe(0x4000);
  });

  it('publica los rangos de inmediatos y offsets', () => {
    expect(IMM18_MIN).toBe(-131072);
    expect(IMM18_MAX).toBe(131071);
    expect(IMM18_UNSIGNED_MAX).toBe(262143);
    expect(OFFSET26_MIN).toBe(-33554432);
    expect(OFFSET26_MAX).toBe(33554431);
  });
});

describe('tabla de instrucciones', () => {
  it('contiene las 36 instrucciones reales del MVP', () => {
    expect(INSTRUCTION_LIST).toHaveLength(36);
  });

  it('no duplica opcodes ni mnemónicos', () => {
    const opcodes = INSTRUCTION_LIST.map((spec) => spec.opcode);
    const mnemonics = INSTRUCTION_LIST.map((spec) => spec.mnemonic);
    expect(new Set(opcodes).size).toBe(opcodes.length);
    expect(new Set(mnemonics).size).toBe(mnemonics.length);
  });

  it('mantiene coherentes formato y operandos', () => {
    for (const spec of INSTRUCTION_LIST) {
      expect(spec.opcode).toBeGreaterThanOrEqual(0);
      expect(spec.opcode).toBeLessThanOrEqual(0x3f);

      for (const operand of spec.operands) {
        if (spec.format === 'R') {
          expect(['rd', 'rs1', 'rs2']).toContain(operand.kind);
        } else if (spec.format === 'I') {
          expect(['rd', 'rs1', 'imm', 'mem']).toContain(operand.kind);
        } else {
          expect(['label']).toContain(operand.kind);
        }
      }

      if (spec.format === 'J' && spec.operands.length > 0) {
        expect(spec.immediate).toBe('signed');
      }
    }
  });

  it('indexa por opcode y por mnemónico', () => {
    expect(instructionByOpcode(0x02)?.mnemonic).toBe('ADD');
    expect(instructionByMnemonic('add')?.opcode).toBe(0x02);
    expect(instructionByMnemonic('BLE')?.flags).toEqual([]);
    expect(instructionByMnemonic('NOPE')).toBeUndefined();
    expect(instructionByOpcode(0x17)).toBeUndefined();
    expect(instructionByOpcode(0x30)).toBeUndefined();
    expect(instructionByOpcode(0x3f)).toBeUndefined();
  });

  it('declara los flags que modifica cada clase', () => {
    expect(INSTRUCTIONS.ADD.flags).toEqual(['Z', 'N', 'C', 'V']);
    expect(INSTRUCTIONS.SUB.flags).toEqual(['Z', 'N', 'C', 'V']);
    expect(INSTRUCTIONS.CMP.flags).toEqual(['Z', 'N', 'C', 'V']);
    expect(INSTRUCTIONS.AND.flags).toEqual(['Z', 'N']);
    expect(INSTRUCTIONS.MUL.flags).toEqual(['Z', 'N']);
    expect(INSTRUCTIONS.DIV.flags).toEqual([]);
    expect(INSTRUCTIONS.MOV.flags).toEqual([]);
    expect(INSTRUCTIONS.LUI.flags).toEqual([]);
    expect(INSTRUCTIONS.BEQ.flags).toEqual([]);
  });

  it('aplica el modo de signo normativo a los inmediatos', () => {
    expect(INSTRUCTIONS.ADDI.immediate).toBe('signed');
    expect(INSTRUCTIONS.CMPI.immediate).toBe('signed');
    expect(INSTRUCTIONS.LW.immediate).toBe('signed');
    expect(INSTRUCTIONS.ANDI.immediate).toBe('unsigned');
    expect(INSTRUCTIONS.ORI.immediate).toBe('unsigned');
    expect(INSTRUCTIONS.LUI.immediate).toBe('unsigned');
    expect(INSTRUCTIONS.SHLI.immediate).toBe('unsigned');
    expect(INSTRUCTIONS.SHRI.immediate).toBe('unsigned');
    expect(INSTRUCTIONS.ADD.immediate).toBe('none');
  });

  it('define las pseudoinstrucciones de ISA.md §5', () => {
    expect(PSEUDO_INSTRUCTIONS.LI.operands).toEqual(['rd', 'immOrLabel']);
    expect(PSEUDO_INSTRUCTIONS.LI.maxWords).toBe(2);
    expect(PSEUDO_INSTRUCTIONS.INC.operands).toEqual(['rd']);
    expect(PSEUDO_INSTRUCTIONS.DEC.operands).toEqual(['rd']);
    expect(PSEUDO_INSTRUCTIONS.CLR.operands).toEqual(['rd']);
    expect(pseudoInstructionByMnemonic('li')?.mnemonic).toBe('LI');
    expect(pseudoInstructionByMnemonic('ADD')).toBeUndefined();
  });
});

describe('señales de control (ISA.md §9)', () => {
  const noSignals = {
    RegWrite: false,
    ALUSrc: false,
    ALUOp: 'NONE',
    MemRead: false,
    MemWrite: false,
    MemToReg: false,
    Branch: false,
    Jump: false,
    FlagsWrite: false,
  };

  it('transcribe las clases ADD, ADDI, LW, SW, BEQ, JMP, CMP y HALT', () => {
    expect(controlSignalsFor(INSTRUCTIONS.ADD)).toEqual({
      ...noSignals,
      RegWrite: true,
      ALUOp: 'ADD',
      FlagsWrite: true,
    });
    expect(controlSignalsFor(INSTRUCTIONS.ADDI)).toEqual({
      ...noSignals,
      RegWrite: true,
      ALUSrc: true,
      ALUOp: 'ADD',
      FlagsWrite: true,
    });
    expect(controlSignalsFor(INSTRUCTIONS.LW)).toEqual({
      ...noSignals,
      RegWrite: true,
      ALUSrc: true,
      ALUOp: 'ADD',
      MemRead: true,
      MemToReg: true,
    });
    expect(controlSignalsFor(INSTRUCTIONS.SW)).toEqual({
      ...noSignals,
      ALUSrc: true,
      ALUOp: 'ADD',
      MemWrite: true,
    });
    expect(controlSignalsFor(INSTRUCTIONS.BEQ)).toEqual({
      ...noSignals,
      Branch: true,
    });
    expect(controlSignalsFor(INSTRUCTIONS.JMP)).toEqual({
      ...noSignals,
      Jump: true,
    });
    expect(controlSignalsFor(INSTRUCTIONS.CMP)).toEqual({
      ...noSignals,
      ALUOp: 'SUB',
      FlagsWrite: true,
    });
    expect(controlSignalsFor(INSTRUCTIONS.HALT)).toEqual(noSignals);
  });

  it('define señales para las 36 instrucciones', () => {
    expect(CONTROL_BY_MNEMONIC.size).toBe(36);

    for (const spec of INSTRUCTION_LIST) {
      const signals = CONTROL_BY_MNEMONIC.get(spec.mnemonic);
      expect(signals).toBeDefined();
      expect(controlSignalsFor(spec)).toEqual(signals);
      expect(typeof signals?.ALUOp).toBe('string');
      expect(signals?.ALUOp.length).toBeGreaterThan(0);
      for (const key of [
        'RegWrite',
        'ALUSrc',
        'MemRead',
        'MemWrite',
        'MemToReg',
        'Branch',
        'Jump',
        'FlagsWrite',
      ] as const) {
        expect(typeof signals?.[key]).toBe('boolean');
      }
    }
  });

  it('mantiene FlagsWrite coherente con los flags de la tabla', () => {
    for (const spec of INSTRUCTION_LIST) {
      expect(controlSignalsFor(spec).FlagsWrite).toBe(spec.flags.length > 0);
    }
  });

  it('marca los accesos de pila de PUSH, POP, CALL y RET', () => {
    expect(controlSignalsFor(INSTRUCTIONS.PUSH)).toEqual({
      ...noSignals,
      MemWrite: true,
    });
    expect(controlSignalsFor(INSTRUCTIONS.POP)).toEqual({
      ...noSignals,
      RegWrite: true,
      MemRead: true,
      MemToReg: true,
    });
    expect(controlSignalsFor(INSTRUCTIONS.CALL)).toEqual({
      ...noSignals,
      MemWrite: true,
      Jump: true,
    });
    expect(controlSignalsFor(INSTRUCTIONS.RET)).toEqual({
      ...noSignals,
      MemRead: true,
      Jump: true,
    });
  });
});

describe('codificación de campos (vectores de ISA.md §10)', () => {
  it('NOP', () => {
    expect(encodeJ(INSTRUCTIONS.NOP.opcode, 0)).toBe(0x00000000);
  });

  it('HALT', () => {
    expect(encodeJ(INSTRUCTIONS.HALT.opcode, 0)).toBe(0x04000000);
  });

  it('ADD R1,R2,R3', () => {
    expect(
      encodeR(INSTRUCTIONS.ADD.opcode, 1, 2, 3),
    ).toBe(0x0848c000);
  });

  it('MUL R2,R2,R1', () => {
    expect(
      encodeR(INSTRUCTIONS.MUL.opcode, 2, 2, 1),
    ).toBe(0x10884000);
  });

  it('CMP R1,R2', () => {
    expect(
      encodeR(INSTRUCTIONS.CMP.opcode, 0, 1, 2),
    ).toBe(0x38048000);
  });

  it('ADDI R1,R0,5', () => {
    expect(
      encodeI(INSTRUCTIONS.ADDI.opcode, 1, 0, 5),
    ).toBe(0x40400005);
  });

  it('ADDI R1,R1,-1', () => {
    expect(
      encodeI(INSTRUCTIONS.ADDI.opcode, 1, 1, -1),
    ).toBe(0x4047ffff);
  });

  it('LI R2,1 se expande a ADDI R2,R0,1', () => {
    expect(
      encodeI(INSTRUCTIONS.ADDI.opcode, 2, 0, 1),
    ).toBe(0x40800001);
  });

  it('CMPI R1,1', () => {
    expect(
      encodeI(INSTRUCTIONS.CMPI.opcode, 0, 1, 1),
    ).toBe(0x54040001);
  });

  it('LUI R1,1', () => {
    expect(
      encodeI(INSTRUCTIONS.LUI.opcode, 1, 0, 1),
    ).toBe(0x58400001);
  });

  it('LW R2,[R1+4]', () => {
    expect(
      encodeI(INSTRUCTIONS.LW.opcode, 2, 1, 4),
    ).toBe(0x60840004);
  });

  it('PUSH R3', () => {
    expect(
      encodeR(INSTRUCTIONS.PUSH.opcode, 3, 0, 0),
    ).toBe(0x70c00000);
  });

  it('JMP con offset -4', () => {
    expect(
      encodeJ(INSTRUCTIONS.JMP.opcode, -4),
    ).toBe(0x83fffffc);
  });

  it('RET', () => {
    expect(encodeJ(INSTRUCTIONS.RET.opcode, 0)).toBe(0x88000000);
  });

  it('BEQ con offset -2', () => {
    expect(
      encodeJ(INSTRUCTIONS.BEQ.opcode, -2),
    ).toBe(0x8ffffffe);
  });
});

describe('extensión de signo', () => {
  it('extiende 18 y 26 bits', () => {
    expect(signExtend(0x3ffff, 18)).toBe(-1);
    expect(signExtend(0x1ffff, 18)).toBe(131071);
    expect(signExtend(0x20000, 18)).toBe(-131072);
    expect(signExtend(0x20001, 18)).toBe(-131071);
    expect(signExtend(0x3ffffff, 26)).toBe(-1);
    expect(signExtend(0x2000000, 26)).toBe(-33554432);
    expect(signExtend(0, 32)).toBe(0);
    expect(signExtend(0xffffffff, 32)).toBe(-1);
  });
});

describe('decode', () => {
  it('separa los campos del formato R', () => {
    const decoded = decode(0x0848c000);
    expect(decoded.opcode).toBe(0x02);
    expect(decoded.mnemonic).toBe('ADD');
    expect(decoded.format).toBe('R');
    expect(decoded.rd).toBe(1);
    expect(decoded.rs1).toBe(2);
    expect(decoded.rs2).toBe(3);
  });

  it('extiende el inmediato con signo en ADDI', () => {
    const decoded = decode(0x4047ffff);
    expect(decoded.spec).toBe(INSTRUCTIONS.ADDI);
    expect(decoded.imm18).toBe(0x3ffff);
    expect(decoded.imm).toBe(-1);
  });

  it('mantiene sin signo el inmediato en LUI', () => {
    const decoded = decode(0x58400001);
    expect(decoded.mnemonic).toBe('LUI');
    expect(decoded.imm).toBe(1);
  });

  it('extiende el offset de los saltos en palabras', () => {
    expect(decode(0x83fffffc).mnemonic).toBe('JMP');
    expect(decode(0x83fffffc).offset).toBe(-4);
    expect(decode(0x8ffffffe).mnemonic).toBe('BEQ');
    expect(decode(0x8ffffffe).offset).toBe(-2);
  });

  it('extrae memoria base e inmediato', () => {
    const decoded = decode(0x60840004);
    expect(decoded.mnemonic).toBe('LW');
    expect(decoded.rd).toBe(2);
    expect(decoded.rs1).toBe(1);
    expect(decoded.imm).toBe(4);
  });

  it('no lanza ante opcodes inválidos o reservados', () => {
    for (const opcode of [0x17, 0x1a, 0x1e, 0x29, 0x30, 0x3f]) {
      const decoded = decode(opcode << 26);
      expect(decoded.opcode).toBe(opcode);
      expect(decoded.spec).toBeNull();
      expect(decoded.mnemonic).toBeNull();
      expect(decoded.format).toBeNull();
    }
  });

  it('reconoce todas las instrucciones de la tabla', () => {
    for (const spec of INSTRUCTION_LIST) {
      const word =
        spec.format === 'R'
          ? encodeR(spec.opcode, 0, 0, 0)
          : spec.format === 'I'
            ? encodeI(spec.opcode, 0, 0, 0)
            : encodeJ(spec.opcode, 0);
      const decoded = decode(word);
      expect(decoded.opcode).toBe(spec.opcode);
      expect(decoded.spec).toBe(spec);
      expect(decoded.mnemonic).toBe(spec.mnemonic);
      expect(decoded.format).toBe(spec.format);
    }
  });
});
