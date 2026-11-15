import { describe, expect, it } from 'vitest';
import {
  assemble,
  type AssemblerErrorCode,
  type Program,
} from '../assembler';
import { decode } from '../isa';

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

function errorCodes(source: string) {
  const result = assemble(source);
  if (result.ok) {
    throw new Error('Se esperaba un error de ensamblado');
  }
  return result.errors;
}

function expectError(
  source: string,
  code: AssemblerErrorCode,
  line = 1,
): void {
  const errors = errorCodes(source);
  expect(errors[0]?.code).toBe(code);
  expect(errors[0]?.line).toBe(line);
}

describe('vectores de codificación de ISA.md §10', () => {
  const vectors: ReadonlyArray<readonly [string, number]> = [
    ['NOP', 0x00000000],
    ['HALT', 0x04000000],
    ['ADD R1,R2,R3', 0x0848c000],
    ['MUL R2,R2,R1', 0x10884000],
    ['CMP R1,R2', 0x38048000],
    ['ADDI R1,R0,5', 0x40400005],
    ['ADDI R1,R1,-1', 0x4047ffff],
    ['LI R2,1', 0x40800001],
    ['CMPI R1,1', 0x54040001],
    ['LUI R1,1', 0x58400001],
    ['LW R2,[R1+4]', 0x60840004],
    ['PUSH R3', 0x70c00000],
    ['JMP -4', 0x83fffffc],
    ['RET', 0x88000000],
    ['BEQ -2', 0x8ffffffe],
  ];

  it.each(vectors)('ensambla %s como 0x%s', (source, word) => {
    const program = assembleOk(source);
    expect(program.words).toHaveLength(1);
    expect(program.words[0]).toBe(word);
    expect(program.instructions[0]?.word).toBe(word);
  });

  it('JMP y BEQ también aceptan etiquetas con el mismo offset', () => {
    const source = [
      'start: NOP',
      'mid:   NOP',
      '       BEQ mid',
      '       JMP start',
    ].join('\n');

    const program = assembleOk(source);
    expect(Array.from(program.words, (word) => word >>> 0)).toEqual([
      0x00000000,
      0x00000000,
      0x8ffffffe,
      0x83fffffc,
    ]);
    expect(program.labels).toEqual({ start: 0x00, mid: 0x04 });
  });
});

describe('programa de referencia: factorial de 5 (ISA.md §11)', () => {
  const source = `
.text
        LI    R1, 5         ; n
        LI    R2, 1         ; acumulador
loop:   CMPI  R1, 1
        BLE   fin
        MUL   R2, R2, R1
        ADDI  R1, R1, -1
        JMP   loop
fin:    HALT                ; resultado: R2 = 120
`;

  it('produce exactamente las 8 palabras esperadas', () => {
    const program = assembleOk(source);
    const expected = [
      0x40400005,
      0x40800001,
      0x54040001,
      0xa0000003,
      0x10884000,
      0x4047ffff,
      0x83fffffb,
      0x04000000,
    ];
    expect(Array.from(program.words, (word) => word >>> 0)).toEqual(expected);
    expect(program.instructions).toHaveLength(8);
    expect(program.instructions.map((entry) => entry.address)).toEqual([
      0x00, 0x04, 0x08, 0x0c, 0x10, 0x14, 0x18, 0x1c,
    ]);
    expect(program.labels).toEqual({ loop: 0x08, fin: 0x1c });
  });
});

describe('LI y pseudoinstrucciones', () => {
  it('expande LI de 32 bits a LUI + ORI y reconstruye el valor', () => {
    const program = assembleOk('LI R3, 0x12345678');
    expect(Array.from(program.words, (word) => word >>> 0)).toEqual([
      0x58c048d1,
      0x48cc1678,
    ]);
    expect(program.instructions.map((entry) => entry.mnemonic)).toEqual([
      'LUI',
      'ORI',
    ]);
    expect(program.instructions.map((entry) => entry.address)).toEqual([0, 4]);

    const lui = decode(program.words[0]);
    const ori = decode(program.words[1]);
    expect(lui.mnemonic).toBe('LUI');
    expect(ori.mnemonic).toBe('ORI');
    expect(((lui.imm << 14) | ori.imm) >>> 0).toBe(0x12345678);
  });

  it('expande LI negativo grande sin perder los 32 bits', () => {
    const program = assembleOk('LI R4, -200000');
    expect(Array.from(program.words, (word) => word >>> 0)).toEqual([
      0x5903fff3,
      0x491032c0,
    ]);

    const lui = decode(program.words[0]);
    const ori = decode(program.words[1]);
    expect(((lui.imm << 14) | ori.imm) >>> 0).toBe((-200000) >>> 0);
  });

  it('usa una sola palabra cuando el inmediato cabe con signo en imm18', () => {
    expect(Array.from(assembleOk('LI R1, -131072').words)).toEqual([
      0x40420000,
    ]);
    expect(Array.from(assembleOk('LI R1, 131071').words)).toEqual([
      0x4041ffff,
    ]);
  });

  it('LI con etiqueta SIEMPRE ocupa dos palabras aunque el valor sea 0', () => {
    const program = assembleOk('start: LI R1, start\nHALT');
    expect(Array.from(program.words, (word) => word >>> 0)).toEqual([
      0x58400000,
      0x48440000,
      0x04000000,
    ]);
    expect(program.instructions[0]?.mnemonic).toBe('LUI');
    expect(program.instructions[1]?.mnemonic).toBe('ORI');
    expect(program.instructions[2]?.address).toBe(0x08);
  });

  it('acepta los límites exactos de cada tipo de inmediato', () => {
    expect(assembleOk('ADDI R1, R0, -131072').words).toHaveLength(1);
    expect(assembleOk('ADDI R1, R0, 131071').words).toHaveLength(1);
    expect(assembleOk('ANDI R1, R0, 262143').words).toHaveLength(1);
    expect(assembleOk('SHLI R1, R1, 31').words).toHaveLength(1);
    expect(assembleOk('SHRI R1, R1, 0').words).toHaveLength(1);
    expect(assembleOk('LW R2, [R1 + 131071]').words).toHaveLength(1);
    expect(assembleOk('LW R2, [R1 - 131072]').words).toHaveLength(1);
  });

  it('reconstruye LI con el máximo sin signo y LI -1 en una palabra', () => {
    const maxUnsigned = assembleOk('LI R1, 0xFFFFFFFF');
    expect(Array.from(maxUnsigned.words, (word) => word >>> 0)).toEqual([
      0x5843ffff,
      0x48443fff,
    ]);
    const lui = decode(maxUnsigned.words[0]);
    const ori = decode(maxUnsigned.words[1]);
    expect(((lui.imm << 14) | ori.imm) >>> 0).toBe(0xffffffff);

    const minusOne = assembleOk('LI R1, -1');
    expect(Array.from(minusOne.words, (word) => word >>> 0)).toEqual([
      0x4043ffff,
    ]);
  });

  it('expande INC, DEC y CLR a instrucciones reales', () => {
    const program = assembleOk('INC R1\nDEC R2\nCLR R3');
    expect(program.instructions.map((entry) => entry.mnemonic)).toEqual([
      'ADDI',
      'ADDI',
      'MOV',
    ]);
    expect(Array.from(program.words, (word) => word >>> 0)).toEqual([
      0x40440001,
      0x408bffff,
      0x3cc00000,
    ]);
  });
});

describe('directivas, etiquetas y datos', () => {
  it('resuelve etiquetas .data desde 0x4000 y serializa little-endian', () => {
    const source = `
.data
arr:    .word 3, 7, 1, 9
buf:    .space 8
after:  .word 0x11223344
.text
main:   LI   R1, arr
        LW   R2, [R1 + 4]
        HALT
`;
    const program = assembleOk(source);

    expect(program.labels).toEqual({
      arr: 0x4000,
      buf: 0x4010,
      after: 0x4018,
      main: 0x0000,
    });
    expect(Array.from(program.dataBytes)).toEqual([
      3, 0, 0, 0,
      7, 0, 0, 0,
      1, 0, 0, 0,
      9, 0, 0, 0,
      0, 0, 0, 0,
      0, 0, 0, 0,
      0x44, 0x33, 0x22, 0x11,
    ]);

    expect(Array.from(program.words, (word) => word >>> 0)).toEqual([
      0x58400001, // LUI R1, 1
      0x48440000, // ORI R1, R1, 0
      0x60840004, // LW R2, [R1 + 4]
      0x04000000, // HALT
    ]);
    expect(program.instructions.map((entry) => entry.address)).toEqual([
      0x00, 0x04, 0x08, 0x0c,
    ]);
  });

  it('permite etiquetas solas, comentarios y líneas vacías', () => {
    const program = assembleOk(`
; comentario
inicio:
        ; otra etiqueta en su propia línea
otra:
        ADDI R1, R0, 2  ; comentario final
fin:
`);
    expect(program.labels).toEqual({ inicio: 0, otra: 0, fin: 4 });
    expect(program.words).toHaveLength(1);
    expect(program.words[0]).toBe(0x40400002);
  });

  it('acepta mayúsculas/minúsculas y las tres bases numéricas', () => {
    const program = assembleOk(
      'add r1, r2, r3\nADDI R4, R0, 0x1F\nADDI R5, R0, 0b101',
    );
    expect(Array.from(program.words, (word) => word >>> 0)).toEqual([
      0x0848c000,
      0x4100001f,
      0x41400005,
    ]);
  });

  it('admite las variantes de direccionamiento [rs1], +imm y -imm', () => {
    const program = assembleOk(
      'LW R2, [R1]\nLW R2, [R1 - 4]\nSW R2, [R3 + 8]',
    );
    expect(Array.from(program.words, (word) => word >>> 0)).toEqual([
      0x60840000,
      0x6087fffc,
      0x648c0008,
    ]);
  });

  it('serializa .word negativos en complemento a dos', () => {
    const program = assembleOk('.data\nx: .word -1, 0xFFFFFFFF');
    expect(program.labels).toEqual({ x: 0x4000 });
    expect(Array.from(program.dataBytes)).toEqual([
      0xff, 0xff, 0xff, 0xff,
      0xff, 0xff, 0xff, 0xff,
    ]);
  });

  it('acepta exactamente el máximo de código y de datos', () => {
    const code = assembleOk(
      Array.from({ length: 4096 }, () => 'NOP').join('\n'),
    );
    expect(code.words).toHaveLength(4096);

    const data = assembleOk('.data\n.space 16384');
    expect(data.dataBytes).toHaveLength(16384);
  });

  it('expone words, dataBytes e instructions tipados para la UI', () => {
    const program = assembleOk('; comentario\nstart: LI R1, 0x12345678\nHALT');
    expect(program.words).toBeInstanceOf(Uint32Array);
    expect(program.dataBytes).toBeInstanceOf(Uint8Array);
    expect(program.instructions[0]).toEqual({
      address: 0x00,
      word: 0x584048d1,
      line: 2,
      source: 'start: LI R1, 0x12345678',
      mnemonic: 'LUI',
    });
    expect(program.instructions[1]?.line).toBe(2);
    expect(program.instructions[2]?.line).toBe(3);
  });
});

describe('errores del ensamblador (ISA.md §6)', () => {
  it('UNKNOWN_MNEMONIC', () => {
    expectError('FOO R1, R2', 'UNKNOWN_MNEMONIC');
    expectError('\n; comentario\nFOO', 'UNKNOWN_MNEMONIC', 3);
  });

  it('INVALID_REGISTER, incluido R16 y SP/PC', () => {
    expectError('ADD R16, R1, R2', 'INVALID_REGISTER');
    expectError('ADD R1, R2, R16', 'INVALID_REGISTER');
    expectError('LW R2, [R20 + 4]', 'INVALID_REGISTER');
    expectError('MOV SP, R1', 'INVALID_REGISTER');
    expectError('MOV PC, R1', 'INVALID_REGISTER');
  });

  it('UNDEFINED_LABEL en saltos y en LI', () => {
    expectError('JMP nowhere', 'UNDEFINED_LABEL');
    expectError('BEQ fin', 'UNDEFINED_LABEL');
    expectError('LI R1, arr', 'UNDEFINED_LABEL');
  });

  it('DUPLICATE_LABEL', () => {
    expectError('a: NOP\na: HALT', 'DUPLICATE_LABEL', 2);
    expectError('.data\nx: .word 1\n.text\nx: HALT', 'DUPLICATE_LABEL', 4);
  });

  it('IMM_OUT_OF_RANGE', () => {
    expectError('ADDI R1, R0, 131072', 'IMM_OUT_OF_RANGE');
    expectError('ADDI R1, R0, -131073', 'IMM_OUT_OF_RANGE');
    expectError('CMPI R1, 200000', 'IMM_OUT_OF_RANGE');
    expectError('ANDI R1, R0, 262144', 'IMM_OUT_OF_RANGE');
    expectError('ORI R1, R0, -1', 'IMM_OUT_OF_RANGE');
    expectError('SHLI R1, R1, 32', 'IMM_OUT_OF_RANGE');
    expectError('SHRI R1, R1, -1', 'IMM_OUT_OF_RANGE');
    expectError('LW R2, [R1 + 131072]', 'IMM_OUT_OF_RANGE');
    expectError('SW R2, [R1 - 131073]', 'IMM_OUT_OF_RANGE');
    expectError('LI R1, 0x100000000', 'IMM_OUT_OF_RANGE');
    expectError('JMP 33554432', 'IMM_OUT_OF_RANGE');
  });

  it('WRONG_OPERAND_COUNT por operandos de más o de menos', () => {
    expectError('ADD R1, R2, R3, R4', 'WRONG_OPERAND_COUNT');
    expectError('ADD R1, R2', 'WRONG_OPERAND_COUNT');
    expectError('ADDI R1, R0', 'WRONG_OPERAND_COUNT');
    expectError('NOP R1', 'WRONG_OPERAND_COUNT');
    expectError('LI R1', 'WRONG_OPERAND_COUNT');
    expectError('LI R1, 2, 3', 'WRONG_OPERAND_COUNT');
    expectError('INC R1, R2', 'WRONG_OPERAND_COUNT');
  });

  it('SYNTAX_ERROR', () => {
    expectError('ADD R1, R2,', 'SYNTAX_ERROR');
    expectError('.data\n.space 6', 'SYNTAX_ERROR', 2);
    expectError('.word 1', 'SYNTAX_ERROR');
    expectError('.data\n.word foo', 'SYNTAX_ERROR', 2);
    expectError('.data\n.space -4', 'SYNTAX_ERROR', 2);
    expectError('.foo', 'SYNTAX_ERROR');
    expectError('LW R1, R2', 'SYNTAX_ERROR');
    expectError('BEQ fin!', 'SYNTAX_ERROR');
    expectError('ADDI R1, R0, label', 'SYNTAX_ERROR');
  });

  it('PROGRAM_TOO_LARGE en código', () => {
    const source = Array.from({ length: 4097 }, () => 'NOP').join('\n');
    expectError(source, 'PROGRAM_TOO_LARGE', 4097);
  });

  it('PROGRAM_TOO_LARGE en datos', () => {
    expectError('.data\n.space 16388', 'PROGRAM_TOO_LARGE', 2);
    expectError('.data\n.space 16384\n.word 1', 'PROGRAM_TOO_LARGE', 3);
  });

  it('nunca lanza excepciones con entradas malformadas', () => {
    const malformed = [
      '',
      '   ',
      '; solo comentario',
      '[',
      ']',
      '.data\n.space',
      '.text\nADD',
      '123',
      'label:',
      'label: : NOP',
      'LW R1, [R2 +]',
      'LW R1, [R2 + 0xZZ]',
      'LI R1, [R2]',
      'JMP 0xZZ',
      '.word 4294967296',
    ];

    for (const source of malformed) {
      expect(() => assemble(source)).not.toThrow();
    }
  });
});
