import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import CpuDatapath from '../src/components/datapath/CpuDatapath';
import type { DatapathState } from '../src/types/datapath';

const baseState: DatapathState = {
  pc: 0,
  ir: 'LDA #5',
  acc: 5,
  sw: { z: 0, n: 0, c: 0, v: 0 },
  aluA: 0,
  aluB: 5,
  aluOp: 'PASS',
  controlSignals: ['ACC_LOAD'],
  activeBuses: [],
  flow: [[{ segments: [{ wire: 'alu-to-acc' }], arrive: ['box-acc'] }]],
  flowId: 1,
  binaryMode: false,
  animations: false,
};

describe('CpuDatapath (snapshot)', () => {
  it('renderiza el datapath con estado base', () => {
    const html = renderToStaticMarkup(React.createElement(CpuDatapath, { state: baseState }));
    expect(html).toMatchSnapshot();
  });

  it('renderiza en modo binario con buses y cables activos', () => {
    const active: DatapathState = {
      ...baseState,
      pc: 10,
      ir: 'ADD 20',
      acc: 255,
      sw: { z: 1, n: 1, c: 1, v: 0 },
      aluA: 200,
      aluB: 55,
      aluOp: 'ADD',
      controlSignals: ['MEM_READ', 'MDR_LOAD', 'ALU_B_LOAD'],
      activeBuses: ['address', 'data'],
      flow: [[{ segments: [{ wire: 'bus-addr-out' }], arrive: ['ram-row'] }]],
      flowId: 2,
      binaryMode: true,
      animations: true,
    };
    const html = renderToStaticMarkup(React.createElement(CpuDatapath, { state: active }));
    expect(html).toMatchSnapshot();
  });
});
