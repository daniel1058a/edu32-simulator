import type { StepTrace, Transfer, TransferPath } from './cpu';

export type SignalKind = 'data' | 'address' | 'control' | 'clock';
export type SignalValue =
  | { readonly type: 'bits'; readonly width: number; readonly value: number }
  | { readonly type: 'label'; readonly width: null; readonly value: string }
  | { readonly type: 'unavailable'; readonly width: number | null; readonly reason: string };

export interface TraceSignal {
  readonly id: string;
  readonly kind: SignalKind;
  readonly direction: 'transfer' | 'input' | 'output';
  readonly path?: TransferPath;
  readonly reading: SignalValue;
}

const routes: Readonly<Record<TransferPath, readonly [SignalKind, number | null]>> = {
  'pc-mar': ['address', 32],
  'mar-ram': ['address', 32],
  'ram-mdr': ['data', 32],
  'mdr-ram': ['data', 32],
  'mdr-ir': ['data', 32],
  'increment-pc': ['address', 32],
  'ir-decoder': ['data', 32],
  'decoder-control': ['control', null],
  'decoder-registers': ['control', null],
  'register-a': ['data', 32],
  'register-b': ['data', 32],
  'immediate-mux': ['data', 18],
  'mux-alu': ['data', 32],
  'control-mux': ['control', null],
  'control-alu': ['control', null],
  'control-ram': ['control', null],
  'alu-mar': ['address', 32],
  'sp-mar': ['address', 32],
  'registers-mdr': ['data', 32],
  'pc-mdr': ['data', 32],
  'alu-result': ['data', 32],
  'alu-writeback': ['data', 32],
  'mdr-writeback': ['data', 32],
  'writeback-registers': ['data', 32],
  'flags-control': ['control', null],
  'result-flags': ['data', null],
  'decoder-branch': ['address', 26],
  'pc-branch': ['address', 32],
  'branch-pc': ['address', 32],
  'mdr-pc': ['address', 32],
};

export function transferKind(path: TransferPath) {
  return routes[path][0];
}

export function observedSignals(trace: StepTrace, transfers: readonly Transfer[]): readonly TraceSignal[] {
  const signals: TraceSignal[] = transfers.map(({ path, value }) => {
    const [kind, width] = routes[path];
    const reading: SignalValue = typeof value === 'string'
      ? { type: 'label', width: null, value }
      : width === null
        ? { type: 'unavailable', width: null, reason: 'El motor no expone el ancho de esta señal.' }
        : { type: 'bits', width, value: (value >>> 0) % (2 ** width) };
    return { id: path, kind, direction: 'transfer', path, reading };
  });
  if (trace.alu) {
    const { op, a, b, result } = trace.alu;
    for (const [id, value] of [
      ['ALU.A', op === 'LUI' ? null : a],
      ['ALU.B', op === 'NOT' || op === 'MOV' ? null : b],
      ['ALU.resultado', result],
    ] as const) {
      signals.push({
        id, kind: 'data', direction: id === 'ALU.resultado' ? 'output' : 'input',
        reading: value === null
          ? { type: 'unavailable', width: 32, reason: 'Esta operación no usa ese operando.' }
          : { type: 'bits', width: 32, value },
      });
    }
  }
  for (const [id, value] of Object.entries(trace.control ?? {})) {
    signals.push({
      id, kind: 'control', direction: 'output',
      reading: typeof value === 'boolean'
        ? { type: 'bits', width: 1, value: Number(value) }
        : { type: 'label', width: null, value },
    });
  }
  signals.push({
    id: 'CLK', kind: 'clock', direction: 'input',
    reading: { type: 'unavailable', width: 1, reason: 'La CPU avanza por micropasos y no modela el nivel de reloj.' },
  });
  return signals;
}
