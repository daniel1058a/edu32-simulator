import type { KeyboardEvent } from 'react';
import type { TransferPath } from '../../core/edu32/cpu';
import { transferKind } from '../../core/edu32/traceSignals';
import FlowLayer, { type FlowSettings } from './FlowLayer';
import { hex, type SimulatorFrame } from './simulatorView';
export const NODES = {
  pc: 'PC', ram: 'Memoria RAM', ir: 'Registro de instrucción',
  control: 'Unidad de control', registers: 'Banco de registros', alu: 'ALU',
} as const;
export type NodeId = keyof typeof NODES;
type Route = { line: string; nodes: NodeId[] };
// Las transferencias internas resaltan el bloque y se detallan en el panel.
const ROUTES: Record<TransferPath, Route> = {
  'pc-mar': { line: 'M290 100 H370', nodes: ['pc', 'ram'] },
  'mar-ram': { line: '', nodes: ['ram'] },
  'ram-mdr': { line: '', nodes: ['ram'] },
  'mdr-ram': { line: '', nodes: ['ram'] },
  'mdr-ir': { line: 'M610 100 H690', nodes: ['ram', 'ir'] },
  'increment-pc': { line: '', nodes: ['pc'] },
  'ir-decoder': { line: 'M810 150 V260', nodes: ['ir', 'control'] },
  'decoder-control': { line: '', nodes: ['control'] },
  'decoder-registers': { line: 'M690 290 H610', nodes: ['control', 'registers'] },
  'register-a': { line: 'M370 285 H290', nodes: ['registers', 'alu'] },
  'register-b': { line: 'M370 310 H290', nodes: ['registers', 'alu'] },
  'immediate-mux': { line: 'M750 150 V190 H230 V260', nodes: ['ir', 'alu'] },
  'mux-alu': { line: '', nodes: ['alu'] },
  'control-mux': { line: 'M750 260 V215 H250 V260', nodes: ['control', 'alu'] },
  'control-alu': { line: 'M775 260 V235 H270 V260', nodes: ['control', 'alu'] },
  'control-ram': { line: 'M720 260 V170 H570 V150', nodes: ['control', 'ram'] },
  'alu-mar': { line: 'M130 260 V170 H410 V150', nodes: ['alu', 'ram'] },
  'sp-mar': { line: '', nodes: ['ram'] },
  'registers-mdr': { line: 'M470 260 V150', nodes: ['registers', 'ram'] },
  'pc-mdr': { line: 'M230 60 V30 H430 V60', nodes: ['pc', 'ram'] },
  'alu-result': { line: '', nodes: ['alu'] },
  'alu-writeback': { line: 'M170 350 V380 H490 V350', nodes: ['alu', 'registers'] },
  'mdr-writeback': { line: 'M510 150 V260', nodes: ['ram', 'registers'] },
  'writeback-registers': { line: '', nodes: ['registers'] },
  'result-flags': { line: '', nodes: ['alu'] },
  'flags-control': { line: 'M210 350 V400 H810 V350', nodes: ['alu', 'control'] },
  'decoder-branch': { line: 'M690 330 H650 V200 H90 V150', nodes: ['control', 'pc'] },
  'pc-branch': { line: '', nodes: ['pc'] },
  'branch-pc': { line: '', nodes: ['pc'] },
  'mdr-pc': { line: 'M550 60 V15 H170 V60', nodes: ['ram', 'pc'] },
};
const MAIN_ROUTES: TransferPath[] = ['pc-mar', 'mdr-ir', 'ir-decoder', 'decoder-registers', 'register-a', 'register-b', 'alu-writeback'];
const POSITIONS: Record<NodeId, readonly [number, number]> = {
  pc: [50, 60], ram: [370, 60], ir: [690, 60],
  control: [690, 260], registers: [370, 260], alu: [50, 260],
};
export function routeTouches(path: TransferPath, node: NodeId) { return ROUTES[path].nodes.includes(node); }
export default function Diagram({ frame, settings, serial, onComplete, onInspect }: {
  frame: SimulatorFrame; settings: FlowSettings; serial: string; onComplete: () => void;
  onInspect: (id: NodeId, trigger: SVGGElement) => void;
}) {
  const transfers = frame.last?.transfers ?? [];
  const active = new Set(transfers.flatMap(({ path }) => ROUTES[path].nodes));
  function inspectKey(event: KeyboardEvent<SVGGElement>, id: NodeId) {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault(); onInspect(id, event.currentTarget);
  }
  return <div className="diagram-scroll">
    <svg className="cpu-diagram compact-datapath" viewBox="0 0 980 425" aria-label="Diagrama interactivo de la CPU EDU-32">
      <defs><pattern id="board-grid" width="18" height="18" patternUnits="userSpaceOnUse">
        <circle cx="1" cy="1" r=".85" fill="#929e96" opacity=".35" />
      </pattern></defs>
      <rect width="980" height="425" fill="url(#board-grid)" />
      <path className="cpu-boundary" d="M25 40 H345 V165 H635 V40 H955 V415 H25 Z" />
      <text className="cpu-boundary-label" x="40" y="32">CPU · EDU-32</text>
      <g fill="none" strokeLinejoin="round" aria-hidden="true">
        {MAIN_ROUTES.map(id => <path key={id} className={`diagram-wire bus-${transferKind(id)}`} d={ROUTES[id].line} />)}
      </g>
      {(Object.keys(NODES) as NodeId[]).map(id => {
        const [x, y] = POSITIONS[id];
        const value = id === 'pc' ? hex(frame.pc, 4) : id === 'ir' ? hex(frame.ir) : null;
        return <g key={id} className={`diagram-node ${active.has(id) ? 'node-active' : ''}`} data-component={id}
          role="button" tabIndex={0} aria-label={NODES[id]}
          onClick={event => onInspect(id, event.currentTarget)} onKeyDown={event => inspectKey(event, id)}>
          <title>Inspeccionar {NODES[id]}</title>
          <rect className="node-body" x={x} y={y} width="240" height="90" />
          <rect className="node-titlebar" x={x + 4} y={y + 4} width="232" height={value ? 29 : 82} />
          <text className="node-title" x={x + 120} y={y + (value ? 24 : 51)} textAnchor="middle">{NODES[id]}</text>
          {value && <text className="node-value" x={x + 120} y={y + 65} textAnchor="middle">{value}</text>}
        </g>;
      })}
      {transfers.length > 0 && <FlowLayer key={serial} settings={settings} onComplete={onComplete} routes={
        transfers.filter(({ path }) => ROUTES[path].line).map(({ path, value }) => ({
          id: path, path: ROUTES[path].line, kind: transferKind(path),
          value: typeof value === 'number' ? hex(value) : value,
        }))} />}
    </svg>
  </div>;
}
