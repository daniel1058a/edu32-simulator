import { describe, expect, it } from 'vitest';
import { Cpu } from '../src/core/cpu';
import { buildFlow } from '../src/adapters/buildFlow';
import { WIRE_PATHS } from '../src/components/datapath/CpuDatapath';
import type { MicroStepEvent } from '../src/core/cpu';

function eventsOf(words: number[], pre?: (cpu: Cpu) => void): MicroStepEvent[] {
  const cpu = new Cpu();
  if (pre) pre(cpu);
  cpu.loadProgram(words);
  return cpu.stepInstruction();
}

function idsInFlow(ev: MicroStepEvent): string[] {
  return buildFlow(ev)
    .flat()
    .flatMap((lane) => lane.segments.map((s) => s.wire));
}

describe('buildFlow', () => {
  it('F1: PC→bus direcciones llega a ram-row', () => {
    const ev = eventsOf([0x1105])[0]!; // LDA #5, F1
    expect(ev.id).toBe('F1');
    expect(buildFlow(ev)).toEqual([
      [
        {
          segments: [
            { wire: 'pc-to-addr' },
            { wire: 'addr-line-b' },
            { wire: 'addr-line-c' },
            { wire: 'bus-addr-out' },
          ],
          arrive: ['ram-row'],
        },
      ],
    ]);
  });

  it('F2: bus datos→IR y PC+2→PC en paralelo', () => {
    const ev = eventsOf([0x1105])[1]!; // F2
    expect(ev.id).toBe('F2');
    const flow = buildFlow(ev);
    expect(flow).toHaveLength(1);
    expect(flow[0]).toHaveLength(2);
    expect(flow[0]![0]).toEqual({
      segments: [
        { wire: 'bus-data-out', reverse: true },
        { wire: 'data-main-c', reverse: true },
        { wire: 'data-main-b', reverse: true },
        { wire: 'data-to-ir' },
      ],
      arrive: ['box-ir'],
    });
    expect(flow[0]![1]).toEqual({
      segments: [
        { wire: 'pc-to-inc' },
        { wire: 'inc-to-addr' },
        { wire: 'addr-line-b', reverse: true },
        { wire: 'pc-to-addr', reverse: true },
      ],
      arrive: ['box-pc'],
    });
  });

  it('D1: IR→CU y luego señales a MUX/ALU', () => {
    const ev = eventsOf([0x1105])[2]!; // D1
    expect(ev.id).toBe('D1');
    const flow = buildFlow(ev);
    expect(flow[0]![0]).toEqual({ segments: [{ wire: 'ir-to-cu' }], arrive: ['box-cu'] });
    expect(flow[1]).toEqual(
      expect.arrayContaining([
        { segments: [{ wire: 'cu-to-mux' }], arrive: ['box-mux'] },
        { segments: [{ wire: 'cu-to-alu' }], arrive: ['box-alu'] },
      ]),
    );
  });

  it('E1 inmediato: IR→MUX y luego MUX/ACC hacia ALU', () => {
    const ev = eventsOf([0x1105]).find((e) => e.id === 'E1'); // LDA #5 no tiene E1, immediate LDA uses E2/W1; use ADD #5: 0x2105
    const addImm = eventsOf([0x2105]).find((e) => e.id === 'E1');
    // ADD inmediato no usa E1 en este núcleo (operando ya en IR). CMP inmediato tampoco.
    // Para caso inmediato según spec con E1, comprobamos estructura de buildFlow con un evento simulado.
    const fake: MicroStepEvent = {
      ...(eventsOf([0x1105])[0]!),
      id: 'E1',
      phase: 'EXECUTE',
      mnemonic: 'ADD',
      mode: 'immediate',
    };
    expect(buildFlow(fake)).toEqual([
      [{ segments: [{ wire: 'ir-to-addr-node' }, { wire: 'node-to-mux' }], arrive: ['box-mux'] }],
      [
        { segments: [{ wire: 'mux-to-alu-b' }], arrive: ['box-alu'] },
        { segments: [{ wire: 'data-left-b', reverse: true }, { wire: 'data-to-alu-a' }], arrive: ['box-alu'] },
      ],
    ]);
    expect(ev).toBeUndefined();
    expect(addImm).toBeUndefined();
  });

  it('E1 memoria (directo): dirección a RAM, dato a MUX y luego a ALU', () => {
    const ev = eventsOf([0x220a], (cpu) => cpu.memory.write(10, 3)).find((e) => e.id === 'E1')!; // ADD 10
    expect(ev).toBeTruthy();
    const flow = buildFlow(ev);
    expect(flow[0]![0]!.segments.at(-1)?.wire).toBe('bus-addr-out');
    expect(flow[1]![0]!.segments.at(-1)?.wire).toBe('data-to-mux');
    expect(flow[2]).toHaveLength(2);
  });

  it('E2: solo parpadean banderas que cambian', () => {
    const fake: MicroStepEvent = {
      ...(eventsOf([0x1105])[0]!),
      id: 'E2',
      phase: 'EXECUTE',
      mnemonic: 'ADD',
      mode: 'immediate',
      swBefore: { z: 0, n: 0, c: 0, v: 0 },
      swAfter: { z: 1, n: 0, c: 1, v: 0 },
    };
    expect(buildFlow(fake)).toEqual([
      [{ segments: [{ wire: 'alu-to-sw' }], arrive: ['sw-z', 'sw-c'] }],
    ]);
  });

  it('W1: resultado de ALU a ACC', () => {
    const ev = eventsOf([0x1105]).find((e) => e.id === 'W1')!; // LDA #5
    expect(buildFlow(ev)).toEqual([[{ segments: [{ wire: 'alu-to-acc' }], arrive: ['box-acc'] }]]);
  });

  it('STA: ACC a RAM y dirección a RAM en paralelo', () => {
    // STA 10 directo: opcode 3 (00011), modo directo 10, operando 10 -> 0x1A0A
    const ev = eventsOf([0x1A0A]).find((e) => e.id === 'W1' && e.mnemonic === 'STA')!;
    expect(ev).toBeTruthy();
    const flow = buildFlow(ev);
    expect(flow).toHaveLength(1);
    expect(flow[0]).toHaveLength(2);
    expect(flow[0]![0]!.segments.at(-1)?.wire).toBe('bus-data-out');
    expect(flow[0]![1]!.segments.at(-1)?.wire).toBe('bus-addr-out');
  });

  it('salto: dirección efectiva al PC', () => {
    const ev = eventsOf([0xB204]).find((e) => e.id === 'W1')!; // JMP 4 (directo)
    expect(buildFlow(ev)).toEqual([
      [{ segments: [{ wire: 'ir-to-addr-node' }, { wire: 'addr-line-a' }, { wire: 'pc-to-addr', reverse: true }], arrive: ['box-pc'] }],
    ]);
  });

  it('todos los wires referenciados existen en el SVG', () => {
    const programs: Array<[number[], ((cpu: Cpu) => void)?]> = [
      [[0x1105]], // LDA #5
      [[0x220a], (cpu) => cpu.memory.write(10, 3)], // ADD 10
      [[0x1A0A]], // STA 10 (directo)
      [[0xB204]], // JMP 4
      [[0xE200]], // CALL 0 (directo)
    ];
    for (const [words, pre] of programs) {
      const evs = eventsOf(words, pre);
      for (const ev of evs) {
        for (const wire of idsInFlow(ev)) {
          expect(WIRE_PATHS).toHaveProperty(wire);
        }
      }
    }
  });
});
