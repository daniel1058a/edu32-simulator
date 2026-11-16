import { describe, expect, it } from 'vitest';
import { microStepToDatapath } from '../src/adapters/microStepToDatapath';
import { Cpu } from '../src/core/cpu';
import { disassemble } from '../src/core/isa';

function cpuWith(source: string): Cpu {
  const cpu = new Cpu();
  // Programa mínimo ensamblado a mano para no depender del ensamblador aquí.
  // LDA #5  => opcode 2, inmediato, operando 5
  // Se codifica como (2<<11)|(1<<8)|5 = 0x1105
  if (source === 'LDA #5') {
    cpu.loadProgram([0x1105]);
    return cpu;
  }
  if (source === 'ADD dir') {
    // ADD 10 (directo): opcode 4, directo(10), operando 10 => 0x220a
    cpu.loadProgram([0x220a]);
    cpu.memory.write(10, 3);
    return cpu;
  }
  throw new Error(`programa de prueba no soportado: ${source}`);
}

describe('microStepToDatapath', () => {
  it('convierte un micropaso en DatapathState copiando señales y registros', () => {
    const cpu = cpuWith('LDA #5');
    const event = cpu.stepMicro(); // F1
    const state = microStepToDatapath(event, { binaryMode: false, animations: true });

    expect(state).toMatchObject({
      pc: event.snapshot.pc,
      ir: event.snapshot.irText,
      acc: event.snapshot.acc,
      sw: event.snapshot.sw,
      aluA: event.aluA,
      aluB: event.aluB,
      aluOp: event.aluOp,
      controlSignals: event.controlSignals,
      activeBuses: event.activeBuses,
      binaryMode: false,
      animations: true,
    });
    expect(Array.isArray(state.flow)).toBe(true);
    expect(typeof state.flowId).toBe('number');
    expect('activeWires' in (state as object)).toBe(false);
    expect(state.ir).toBe(disassemble(event.snapshot.ir));
  });

  it('refleja binaryMode y animations según las opciones', () => {
    const cpu = cpuWith('LDA #5');
    const event = cpu.stepMicro();

    expect(microStepToDatapath(event, { binaryMode: true, animations: false })).toMatchObject({
      binaryMode: true,
      animations: false,
    });
  });

  it('usa el IR simbólico tras la carga en F2 y actualiza registros en W1', () => {
    const cpu = cpuWith('LDA #5');
    cpu.stepMicro(); // F1
    const f2 = microStepToDatapath(cpu.stepMicro(), { binaryMode: false, animations: true });
    expect(f2.ir).toBe('LDA #5');

    cpu.stepMicro(); // D1
    cpu.stepMicro(); // E2
    const w1 = microStepToDatapath(cpu.stepMicro(), { binaryMode: false, animations: true });
    expect(w1.acc).toBe(5);
    expect(w1.controlSignals).toEqual(['ACC_LOAD']);
    expect(w1.flow.length).toBeGreaterThan(0);
  });

  it('propaga señales de lectura de memoria y ALU en una operación con operando directo', () => {
    const cpu = cpuWith('ADD dir');
    cpu.acc; // noop
    // Forzar ACC inicial para comprobar aluA/resultado visual.
    // Se usa LDA no disponible; en su lugar cargamos estado vía programa: acc empieza en 0.
    cpu.stepInstruction(); // ADD 10 con ACC=0, mem[10]=3
    // Tomamos un evento representativo ejecutando paso a paso de nuevo.
    const cpu2 = cpuWith('ADD dir');
    cpu2.stepMicro(); // F1
    cpu2.stepMicro(); // F2
    cpu2.stepMicro(); // D1
    const e1 = microStepToDatapath(cpu2.stepMicro(), { binaryMode: false, animations: true });
    expect(e1.controlSignals).toEqual(['MEM_READ', 'MDR_LOAD', 'ALU_B_LOAD']);
    expect(e1.activeBuses).toEqual(['address', 'data']);
    expect(e1.flow.length).toBeGreaterThan(0);

    const e2 = microStepToDatapath(cpu2.stepMicro(), { binaryMode: false, animations: true });
    expect(e2.aluOp).toBe('ADD');
    expect(e2.controlSignals).toEqual(['ALU_ADD', 'SW_LOAD']);
  });

  it('devuelve copias independientes (no aliasa arreglos/objetos del evento)', () => {
    const cpu = cpuWith('LDA #5');
    const event = cpu.stepMicro();
    const state = microStepToDatapath(event, { binaryMode: false, animations: true });

    state.controlSignals.push('X');
    state.activeBuses.push('control');
    state.sw.z = 1;
    state.flow.push([{ segments: [{ wire: 'pc-to-addr' }] }]);

    expect(event.controlSignals).not.toContain('X');
    expect(event.activeBuses).not.toContain('control');
    expect(event.snapshot.sw.z).toBe(0);
  });
});
