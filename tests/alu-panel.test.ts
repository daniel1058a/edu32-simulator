import React from 'react';
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import AluPanel from '../src/components/alu-panel/AluPanel';
import { CPUProvider } from '../src/state/CPUContext';
import type { MicroStepEvent } from '../src/core/cpu';

function renderPanel(event: MicroStepEvent | null) {
  return renderToStaticMarkup(
    React.createElement(CPUProvider, null, React.createElement(AluPanel, { lastEvent: event })),
  );
}

const execEvent: MicroStepEvent = {
  phase: 'EXECUTE',
  id: 'E2',
  pcBefore: 0,
  activeWires: ['cu-to-alu'],
  activeBuses: [],
  controlSignals: ['ALU_ADD', 'SW_LOAD'],
  aluA: 32767,
  aluB: 1,
  aluOp: 'ADD',
  aluResult: 0x8000,
  mnemonic: 'ADD',
  mode: 'immediate',
  swBefore: { z: 0, n: 0, c: 0, v: 0 },
  swAfter: { z: 0, n: 1, c: 0, v: 1 },
  snapshot: {
    pc: 2,
    ir: 0,
    irText: 'ADD #1',
    acc: 32767,
    sw: { z: 0, n: 1, c: 0, v: 1 },
    sp: 254,
    mar: 0,
    mdr: 0,
    halted: false,
  },
};

describe('AluPanel', () => {
  it('muestra mensaje cuando no hay micropaso de EXECUTE activo', () => {
    const html = renderPanel(null);
    expect(html).toContain('Sin micropaso de EXECUTE activo');
    expect(html).toContain('Tabla de referencia de operaciones ALU');
  });

  it('muestra operación, operandos, resultado y banderas en EXECUTE', () => {
    const html = renderPanel(execEvent);
    expect(html).toContain('Operación:');
    expect(html).toContain('ADD');
    expect(html).toContain('Operando A:');
    expect(html).toContain('32767');
    expect(html).toContain('0x7FFF');
    expect(html).toContain('Operando B:');
    expect(html).toContain('Resultado:');
    expect(html).toContain('32768 (0x8000');
    expect(html).toContain('Z=0');
    expect(html).toContain('N=1');
    expect(html).toContain('C=0');
    expect(html).toContain('V=1');
    expect(html).toContain('porque el resultado');
  });

  it('incluye selector de ejemplos y tabla de referencia', () => {
    const html = renderPanel(null);
    expect(html).toContain('Ejemplos de ALU');
    expect(html).toContain('alu-desbordamiento');
    expect(html).toContain('alu-acarreo');
    expect(html).toContain('alu-desplazamientos');
    expect(html).toContain('alu-rotaciones');
    expect(html).toContain('SHL');
    expect(html).toContain('ROR');
  });
});
