import { describe, expect, it } from 'vitest';
import {
  OPCODES,
  decode,
  encode,
  opcodeInfo,
  type AddressingMode,
  type Instruction,
} from '../src/core/isa';
import { assemble, type AssemblerError, type Program } from '../src/core/assembler';

/** Mnemónicos de la tabla de AGENTS.md §3, en orden de opcode. */
const MNEMONICS = [
  'NOP',
  'HLT',
  'LDA',
  'STA',
  'ADD',
  'SUB',
  'MUL',
  'DIV',
  'MOD',
  'AND',
  'OR',
  'XOR',
  'NOT',
  'NEG',
  'SHL',
  'SHR',
  'SAR',
  'ROL',
  'ROR',
  'CMP',
  'INC',
  'DEC',
  'JMP',
  'JZ',
  'JNZ',
  'JN',
  'JC',
  'JV',
  'CALL',
  'RET',
  'PUSH',
  'POP',
];

function instr(mnemonic: string, mode: AddressingMode, operand = 0): Instruction {
  const info = opcodeInfo(mnemonic);
  if (!info) throw new Error(`mnemónico de prueba desconocido: ${mnemonic}`);
  return { opcode: info.opcode, mode, operand };
}

function programOf(result: Program | AssemblerError[]): Program {
  if (Array.isArray(result)) throw new Error(`errores inesperados: ${JSON.stringify(result)}`);
  return result;
}

function errorsOf(result: Program | AssemblerError[]): AssemblerError[] {
  if (!Array.isArray(result)) {
    throw new Error(`se esperaban errores, pero ensambló: ${JSON.stringify(result.words)}`);
  }
  return result;
}

describe('isa: tabla de opcodes (§3)', () => {
  it('tiene los 32 opcodes en el orden de la tabla', () => {
    expect(OPCODES).toHaveLength(32);
    expect(OPCODES.map((info) => info.mnemonic)).toEqual(MNEMONICS);
  });

  it('asigna a cada opcode el índice de la tabla', () => {
    OPCODES.forEach((info, index) => expect(info.opcode).toBe(index));
  });

  it('declara al menos un modo por opcode y banderas válidas', () => {
    for (const info of OPCODES) {
      expect(info.modes.length).toBeGreaterThan(0);
      for (const flag of info.flags) expect(['Z', 'N', 'C', 'V']).toContain(flag);
    }
  });
});

describe('isa: encode/decode (§3)', () => {
  it('hace round-trip de los 32 opcodes en todos sus modos', () => {
    for (const info of OPCODES) {
      for (const mode of info.modes) {
        const original: Instruction = {
          opcode: info.opcode,
          mode,
          operand: mode === 'implied' ? 0 : 0x2a,
        };
        const word = encode(original);
        expect(decode(word)).toEqual(original);
        expect((word >> 11) & 0x1f).toBe(info.opcode);
      }
    }
  });

  it('deja el bit reservado «r» a 0 y usa 16 bits', () => {
    for (const info of OPCODES) {
      for (const mode of info.modes) {
        const word = encode({ opcode: info.opcode, mode, operand: 0xff });
        expect(word & 0b10000000000).toBe(0);
        expect(word).toBeLessThanOrEqual(0xffff);
      }
    }
  });

  it('codifica las palabras esperadas', () => {
    expect(encode(instr('NOP', 'implied'))).toBe(0x0000);
    expect(encode(instr('HLT', 'implied'))).toBe(0x0800);
    expect(encode(instr('ADD', 'immediate', 5))).toBe(0x2105);
    expect(encode(instr('LDA', 'direct', 10))).toBe(0x120a);
    expect(encode(instr('LDA', 'indirect', 10))).toBe(0x130a);
    expect(encode(instr('LDA', 'immediate', 0xff))).toBe(0x11ff);
    expect(encode(instr('JMP', 'direct', 4))).toBe(0xb204);
    expect(encode(instr('RET', 'implied'))).toBe(0xe800);
    expect(encode(instr('PUSH', 'implied'))).toBe(0xf000);
    expect(encode(instr('POP', 'implied'))).toBe(0xf800);
  });

  it('rechaza opcodes y operandos fuera de rango', () => {
    expect(() => encode({ opcode: 32, mode: 'implied', operand: 0 })).toThrow(RangeError);
    expect(() => encode({ opcode: -1, mode: 'implied', operand: 0 })).toThrow(RangeError);
    expect(() => encode({ opcode: 2, mode: 'direct', operand: 256 })).toThrow(RangeError);
    expect(() => encode({ opcode: 2, mode: 'direct', operand: 1.5 })).toThrow(RangeError);
    expect(() => decode(0x10000)).toThrow(RangeError);
  });
});

describe('assembler: programas (§3)', () => {
  it('ensambla la suma simple con .word y comentarios', () => {
    const source = [
      '; suma simple',
      'LDA #5   ; ACC = 5',
      'ADD #3',
      'STA resultado',
      'HLT',
      'resultado: .word 0',
    ].join('\n');

    const program = programOf(assemble(source));

    expect(program.words).toEqual([0x1105, 0x2103, 0x1a08, 0x0800, 0x0000]);
    expect(program.labels).toEqual({ resultado: 8 });
    expect(program.listing).toEqual([
      { line: 2, addr: 0, word: 0x1105, text: 'LDA #5' },
      { line: 3, addr: 2, word: 0x2103, text: 'ADD #3' },
      { line: 4, addr: 4, word: 0x1a08, text: 'STA resultado' },
      { line: 5, addr: 6, word: 0x0800, text: 'HLT' },
      { line: 6, addr: 8, word: 0x0000, text: 'resultado: .word 0' },
    ]);
  });

  it('ensambla el bucle contador con etiquetas hacia adelante y hacia atrás', () => {
    const source = [
      '        LDA #0',
      '        STA cont',
      'bucle:  LDA cont',
      '        ADD #1',
      '        STA cont',
      '        CMP #10',
      '        JNZ bucle',
      '        HLT',
      'cont:   .word 0',
    ].join('\n');

    const program = programOf(assemble(source));

    expect(program.words).toEqual([
      0x1100, 0x1a10, 0x1210, 0x2101, 0x1a10, 0x990a, 0xc204, 0x0800, 0x0000,
    ]);
    expect(program.labels).toEqual({ cont: 16, bucle: 4 });
  });

  it('resuelve una etiqueta hacia adelante', () => {
    const program = programOf(assemble(['JMP fin', 'LDA #1', 'fin: HLT'].join('\n')));

    expect(program.words).toEqual([0xb204, 0x1101, 0x0800]);
    expect(program.labels).toEqual({ fin: 4 });
  });

  it('resuelve una etiqueta hacia atrás', () => {
    const program = programOf(assemble(['inicio: INC', 'JMP inicio'].join('\n')));

    expect(program.words).toEqual([0xa000, 0xb200]);
    expect(program.labels).toEqual({ inicio: 0 });
  });

  it('ensambla los modos inmediato, directo e indirecto', () => {
    const program = programOf(
      assemble(['LDA #-1', 'LDA 10', 'LDA [10]', 'LDA [ptr]', 'ptr: .word 2'].join('\n')),
    );

    expect(program.words).toEqual([0x11ff, 0x120a, 0x130a, 0x1308, 0x0002]);
    expect(program.labels).toEqual({ ptr: 8 });
  });

  it('acepta los límites del inmediato de 8 bits con signo', () => {
    const program = programOf(assemble(['LDA #127', 'LDA #-128'].join('\n')));

    expect(program.words).toEqual([0x117f, 0x1180]);
  });

  it('ensambla .word con valores de 16 bits y con etiquetas', () => {
    const program = programOf(
      assemble(['.word -1', '.word 65535', '.word etiqueta', 'etiqueta: NOP'].join('\n')),
    );

    expect(program.words).toEqual([0xffff, 0xffff, 0x0006, 0x0000]);
    expect(program.labels).toEqual({ etiqueta: 6 });
  });

  it('ignora líneas vacías y de solo comentario, y asigna direcciones pares', () => {
    const source = ['; cabecera', '', '   NOP', '   ; otra nota', 'NOP'].join('\n');
    const program = programOf(assemble(source));

    expect(program.words).toEqual([0x0000, 0x0000]);
    program.listing.forEach((entry, index) => {
      expect(entry.addr).toBe(index * 2);
      expect(entry.addr % 2).toBe(0);
    });
  });

  it('admite exactamente 128 palabras', () => {
    const program = programOf(assemble(Array.from({ length: 128 }, () => 'NOP').join('\n')));

    expect(program.words).toHaveLength(128);
  });
});

describe('assembler: errores (§3)', () => {
  it('SYNTAX_ERROR: instrucción sin operando', () => {
    const errors = errorsOf(assemble('LDA'));

    expect(errors).toHaveLength(1);
    expect(errors[0]!.code).toBe('SYNTAX_ERROR');
    expect(errors[0]!.line).toBe(1);
    expect(errors[0]!.message).toMatch(/operando/i);
  });

  it('SYNTAX_ERROR: modo de direccionamiento no permitido', () => {
    expect(errorsOf(assemble('STA #5'))[0]!.code).toBe('SYNTAX_ERROR');
    expect(errorsOf(assemble('NOP #1'))[0]!.code).toBe('SYNTAX_ERROR');
    expect(errorsOf(assemble('JMP #4'))[0]!.code).toBe('SYNTAX_ERROR');
  });

  it('SYNTAX_ERROR: directiva desconocida', () => {
    expect(errorsOf(assemble('.byte 1'))[0]!.code).toBe('SYNTAX_ERROR');
    expect(errorsOf(assemble('.word'))[0]!.code).toBe('SYNTAX_ERROR');
  });

  it('SYNTAX_ERROR: etiqueta y corchetes mal formados', () => {
    expect(errorsOf(assemble('1x: NOP'))[0]!.code).toBe('SYNTAX_ERROR');
    expect(errorsOf(assemble('LDA [10'))[0]!.code).toBe('SYNTAX_ERROR');
  });

  it('UNKNOWN_MNEMONIC: mnemónico inexistente', () => {
    const errors = errorsOf(assemble('NOP\nFOO #1'));

    expect(errors).toHaveLength(1);
    expect(errors[0]!.code).toBe('UNKNOWN_MNEMONIC');
    expect(errors[0]!.line).toBe(2);
  });

  it('UNKNOWN_MNEMONIC: los mnemónicos distinguen mayúsculas (decisión provisional)', () => {
    // TODO(pregunta): AGENTS.md no aclara si los mnemónicos son insensibles a mayúsculas.
    expect(errorsOf(assemble('lda #5'))[0]!.code).toBe('UNKNOWN_MNEMONIC');
  });

  it('UNKNOWN_LABEL: etiqueta no definida', () => {
    const errors = errorsOf(assemble('NOP\nJMP destino'));

    expect(errors).toHaveLength(1);
    expect(errors[0]!.code).toBe('UNKNOWN_LABEL');
    expect(errors[0]!.line).toBe(2);
  });

  it('UNKNOWN_LABEL: también en modo indirecto', () => {
    const errors = errorsOf(assemble('LDA [tabla]'));

    expect(errors[0]!.code).toBe('UNKNOWN_LABEL');
    expect(errors[0]!.line).toBe(1);
  });

  it('DUPLICATE_LABEL: etiqueta repetida', () => {
    const errors = errorsOf(assemble('x: NOP\nx: NOP'));

    expect(errors).toHaveLength(1);
    expect(errors[0]!.code).toBe('DUPLICATE_LABEL');
    expect(errors[0]!.line).toBe(2);
  });

  it('OPERAND_OUT_OF_RANGE: inmediato, dirección y valor de .word', () => {
    expect(errorsOf(assemble('LDA #128'))[0]!.code).toBe('OPERAND_OUT_OF_RANGE');
    expect(errorsOf(assemble('LDA #-129'))[0]!.code).toBe('OPERAND_OUT_OF_RANGE');
    expect(errorsOf(assemble('LDA 300'))[0]!.code).toBe('OPERAND_OUT_OF_RANGE');
    expect(errorsOf(assemble('.word 70000'))[0]!.code).toBe('OPERAND_OUT_OF_RANGE');
    expect(errorsOf(assemble('.word -32769'))[0]!.code).toBe('OPERAND_OUT_OF_RANGE');
  });

  it('PROGRAM_TOO_LARGE: más de 128 palabras', () => {
    const source = Array.from({ length: 129 }, () => 'NOP').join('\n');
    const errors = errorsOf(assemble(source));

    expect(errors).toHaveLength(1);
    expect(errors[0]!.code).toBe('PROGRAM_TOO_LARGE');
    expect(errors[0]!.line).toBe(129);
  });

  it('acumula varios errores con su línea', () => {
    const errors = errorsOf(assemble('FOO\nNOP\nBAR'));

    expect(errors.map((error) => error.code)).toEqual(['UNKNOWN_MNEMONIC', 'UNKNOWN_MNEMONIC']);
    expect(errors.map((error) => error.line)).toEqual([1, 3]);
  });
});
