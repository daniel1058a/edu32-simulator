import { describe, expect, it } from 'vitest';
import type { DatapathState } from '../src/types/datapath';

/**
 * Prueba trivial de andamiaje: comprueba que el contrato `DatapathState` (AGENTS.md §5)
 * es utilizable desde las pruebas.
 */
describe('andamiaje del proyecto', () => {
  it('construye un DatapathState válido', () => {
    const state: DatapathState = {
      pc: 0,
      ir: 'NOP',
      acc: 0,
      sw: { z: 1, n: 0, c: 0, v: 0 },
      aluA: 0,
      aluB: 0,
      aluOp: 'NINGUNA',
      controlSignals: [],
      activeBuses: [],
      flow: [],
      flowId: 1,
      binaryMode: false,
      animations: true,
    };

    expect(state.pc).toBe(0);
    expect(state.sw.z).toBe(1);
    expect(state.flow).toEqual([]);
  });
});
