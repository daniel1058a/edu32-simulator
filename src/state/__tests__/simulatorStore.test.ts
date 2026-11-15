import { describe, expect, it } from 'vitest';
import {
  createSimulatorStore,
  DEFAULT_SOURCE,
  MEM_WINDOW_SIZE,
  type SimulatorState,
} from '../simulatorStore';

const FACTORIAL = DEFAULT_SOURCE;

function assembledStore(): ReturnType<typeof createSimulatorStore> {
  const store = createSimulatorStore(FACTORIAL);
  store.assembleSource();
  return store;
}

function runToStop(
  store: ReturnType<typeof createSimulatorStore>,
  limit = 1000,
): void {
  let steps = 0;
  while (store.getState().status === 'RUNNING' && steps < limit) {
    store.stepInstruction();
    steps += 1;
  }
}

function cpuPart(state: SimulatorState) {
  return {
    registers: state.registers,
    pc: state.pc,
    sp: state.sp,
    ir: state.ir,
    flags: state.flags,
    phase: state.phase,
    status: state.status,
    fault: state.fault,
    instructionCount: state.instructionCount,
  };
}

function trackingPart(state: SimulatorState) {
  return {
    currentInstructionAddress: state.currentInstructionAddress,
    currentTraces: state.currentTraces,
    lastTrace: state.lastTrace,
    lastAlu: state.lastAlu,
    lastMemAccess: state.lastMemAccess,
    lastRegWrites: state.lastRegWrites,
    previousFlags: state.previousFlags,
    previousRegisters: state.previousRegisters,
    readRegs: state.readRegs,
  };
}

describe('estado inicial', () => {
  it('ensambla el factorial de ISA.md §11 y deja la CPU recién cargada', () => {
    const store = createSimulatorStore();
    expect(store.getState().source).toBe(FACTORIAL);
    expect(store.getState().program).toBeNull();
    expect(store.getState().status).toBe('RUNNING');

    store.assembleSource();
    const state = store.getState();

    expect(state.program).not.toBeNull();
    expect(state.assembleErrors).toEqual([]);
    expect(state.pc).toBe(0x0000);
    expect(state.sp).toBe(0x10000);
    expect(state.ir).toBe(0);
    expect(state.phase).toBe('FETCH');
    expect(state.status).toBe('RUNNING');
    expect(state.fault).toBeNull();
    expect(state.instructionCount).toBe(0);
    expect(state.registers).toEqual(Array(16).fill(0));
    expect(state.flags).toEqual({ Z: false, N: false, C: false, V: false });
    expect(state.currentInstructionAddress).toBeNull();
    expect(state.currentTraces).toEqual([]);
    expect(state.lastTrace).toBeNull();
    expect(state.lastAlu).toBeNull();
    expect(state.lastMemAccess).toBeNull();
    expect(state.lastRegWrites).toBeNull();
    expect(state.previousFlags).toBeNull();
    expect(state.previousRegisters).toBeNull();
    expect(state.readRegs).toEqual([]);
    expect(state.memWindowBase).toBe(0x0000);
  });

  it('sin ensamblar, las acciones de paso no hacen nada', () => {
    const store = createSimulatorStore();
    const before = store.getState();

    store.stepPhase();
    store.stepInstruction();

    expect(store.getState()).toBe(before);
  });
});

describe('stepPhase', () => {
  it('mantiene la dirección de la instrucción durante las 4 fases y vacía trazas al empezar otra', () => {
    const store = assembledStore();

    const phases = ['FETCH', 'DECODE', 'EXECUTE', 'WRITEBACK'] as const;

    phases.forEach((phase, index) => {
      store.stepPhase();
      const state = store.getState();
      expect(state.currentInstructionAddress).toBe(0x0000);
      expect(state.currentTraces).toHaveLength(index + 1);
      expect(state.currentTraces[index]?.phase).toBe(phase);
      expect(state.lastTrace?.phase).toBe(phase);
    });

    expect(store.getState().instructionCount).toBe(1);

    store.stepPhase();
    const next = store.getState();
    expect(next.currentInstructionAddress).toBe(0x0004);
    expect(next.currentTraces).toHaveLength(1);
    expect(next.currentTraces[0]?.phase).toBe('FETCH');
    expect(next.lastTrace?.phase).toBe('FETCH');
  });

  it('registra los registros leídos en DECODE', () => {
    const store = assembledStore();

    store.stepPhase();
    store.stepPhase();

    const state = store.getState();
    expect(state.lastTrace?.phase).toBe('DECODE');
    // La primera instrucción es ADDI R1, R0, 5 (LI expandido).
    expect(state.readRegs).toEqual([1, 0]);
  });

  it('guarda la ALU, las flags previas y los registros previos de la fase', () => {
    const store = createSimulatorStore(`
.text
        LI  R1, 3
        LI  R2, 4
        ADD R3, R1, R2
        HALT
`);
    store.assembleSource();

    store.stepInstruction();
    store.stepInstruction();
    const beforeAdd = store.getState();
    store.stepPhase();
    store.stepPhase();
    store.stepPhase();

    const state = store.getState();
    expect(state.lastAlu).toMatchObject({
      op: 'ADD',
      a: 3,
      b: 4,
      result: 7,
    });
    expect(state.previousRegisters).toEqual(beforeAdd.registers);
    expect(state.previousFlags).toEqual(beforeAdd.flags);
    expect(state.registers[3]).toBe(0);
  });
});

describe('stepInstruction', () => {
  it('ejecuta el factorial hasta HALT con R2 = 120', () => {
    const store = assembledStore();
    runToStop(store);

    const state = store.getState();
    expect(state.status).toBe('HALTED');
    expect(state.registers[2]).toBe(120);
    expect(state.registers[1]).toBe(1);
    expect(state.fault).toBeNull();
    expect(state.instructionCount).toBe(25);
    expect(state.lastTrace?.phase).toBe('WRITEBACK');
  });

  it('conserva lastMemAccess tras una instrucción que no accede a memoria', () => {
    const store = createSimulatorStore(`
.text
        LI   R1, 0x4000
        LI   R2, 99
        SW   R2, [R1]
        ADDI R3, R2, 1
        HALT
`);
    store.assembleSource();

    store.stepInstruction();
    store.stepInstruction();
    store.stepInstruction();
    const afterStore = store.getState();
    expect(afterStore.lastMemAccess).toEqual({
      kind: 'W',
      addr: 0x4000,
      value: 99,
    });

    store.stepInstruction();
    const afterAdd = store.getState();
    expect(afterAdd.lastMemAccess).toEqual(afterStore.lastMemAccess);
  });

  it('deja lastRegWrites y previousRegisters coherentes tras ADD', () => {
    const store = createSimulatorStore(`
.text
        LI  R1, 3
        LI  R2, 4
        ADD R3, R1, R2
        HALT
`);
    store.assembleSource();

    store.stepInstruction();
    store.stepInstruction();
    const beforeAdd = store.getState().registers;

    store.stepInstruction();
    const state = store.getState();

    expect(state.lastRegWrites).toEqual([
      { reg: 'R3', old: 0, new: 7 },
    ]);
    expect(state.previousRegisters).toEqual(beforeAdd);
    expect(state.registers[3]).toBe(7);
    expect(state.readRegs).toEqual([3, 1, 2]);
  });
});

describe('errores de ensamblado', () => {
  it('guarda línea y código sin tocar la CPU ya cargada', () => {
    const store = assembledStore();
    store.stepInstruction();
    const before = store.getState();

    store.setSource('ADD R99, R1, R2');
    store.assembleSource();
    const after = store.getState();

    expect(after.assembleErrors).toHaveLength(1);
    expect(after.assembleErrors[0]?.line).toBe(1);
    expect(after.assembleErrors[0]?.code).toBe('INVALID_REGISTER');
    expect(after.program).toBe(before.program);
    expect(cpuPart(after)).toEqual(cpuPart(before));
    expect(trackingPart(after)).toEqual(trackingPart(before));
  });
});

describe('faults', () => {
  it('DIV_BY_ZERO deja FAULT y los pasos posteriores no cambian el estado', () => {
    const store = createSimulatorStore(`
.text
        LI  R1, 10
        LI  R2, 0
        DIV R3, R1, R2
        HALT
`);
    store.assembleSource();
    runToStop(store);

    const faulted = store.getState();
    expect(faulted.status).toBe('FAULT');
    expect(faulted.fault).toEqual({ code: 'DIV_BY_ZERO', pc: 0x0008 });
    expect(faulted.instructionCount).toBe(2);

    store.stepPhase();
    expect(store.getState()).toBe(faulted);

    store.stepInstruction();
    expect(store.getState()).toBe(faulted);
  });
});

describe('reset', () => {
  it('deja el estado como recién ensamblado', () => {
    const store = assembledStore();
    store.stepInstruction();
    store.stepInstruction();
    expect(store.getState().instructionCount).toBe(2);

    store.reset();
    const state = store.getState();

    expect(state.program).not.toBeNull();
    expect(state.assembleErrors).toEqual([]);
    expect(state.pc).toBe(0x0000);
    expect(state.sp).toBe(0x10000);
    expect(state.ir).toBe(0);
    expect(state.phase).toBe('FETCH');
    expect(state.status).toBe('RUNNING');
    expect(state.fault).toBeNull();
    expect(state.instructionCount).toBe(0);
    expect(state.registers).toEqual(Array(16).fill(0));
    expect(state.flags).toEqual({ Z: false, N: false, C: false, V: false });
    expect(trackingPart(state)).toEqual(trackingPart(assembledStore().getState()));
  });
});

describe('memWindowBase', () => {
  it('se normaliza a múltiplos de 256 y se mantiene dentro de memoria', () => {
    const store = createSimulatorStore();

    store.setMemWindowBase(0x1234);
    expect(store.getState().memWindowBase).toBe(0x1200);

    store.setMemWindowBase(-10);
    expect(store.getState().memWindowBase).toBe(0x0000);

    store.setMemWindowBase(0xfffff);
    expect(store.getState().memWindowBase).toBe(0x10000 - MEM_WINDOW_SIZE);
  });
});

describe('subscribe y dispatch', () => {
  it('notifica en cada cambio y la función devuelta cancela la suscripción', () => {
    const store = createSimulatorStore();
    const received: SimulatorState[] = [];
    const unsubscribe = store.subscribe((state) => received.push(state));

    store.setSource('HALT');
    expect(received).toHaveLength(1);
    expect(received[0]?.source).toBe('HALT');

    store.dispatch({ type: 'assembleSource' });
    expect(received).toHaveLength(2);
    expect(received[1]?.program).not.toBeNull();

    store.dispatch({ type: 'stepPhase' });
    expect(received).toHaveLength(3);
    expect(received[2]?.currentTraces).toHaveLength(1);

    unsubscribe();
    store.setSource('NOP');
    expect(received).toHaveLength(3);
  });
});
