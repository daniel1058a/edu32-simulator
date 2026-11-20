import type { KeyboardEvent, ReactNode } from 'react';
import type { TransferPath } from '../../core/edu32/cpu';
import { FLAG_ORDER } from '../../core/edu32/isa';
import { hex, instructionDetails, type SimulatorFrame } from './simulatorView';

export const NODES = {
  pc: 'Contador de programa',
  addressMux: 'MUX de direcciones',
  mar: 'Registro de direcciones',
  ram: 'Memoria RAM',
  ir: 'Registro de instrucción',
  mdr: 'Registro de datos',
  decoder: 'Decodificador',
  control: 'Unidad de control',
  registers: 'Banco de registros',
  operandMux: 'MUX del operando B',
  alu: 'Unidad aritmético-lógica',
  flags: 'Banderas de estado',
  sp: 'Puntero de pila',
  nextPc: 'Cálculo del próximo PC',
  pcMux: 'MUX del próximo PC',
  writeback: 'MUX de escritura',
} as const;

export type NodeId = keyof typeof NODES;
type Bus = 'data' | 'address' | 'control';
type Route = { bus: Bus; line: string; nodes: NodeId[] };

const ROUTES: Record<TransferPath, Route> = {
  'pc-mar': { bus: 'address', line: 'M170 104 H305', nodes: ['pc', 'addressMux', 'mar'] },
  'mar-ram': { bus: 'address', line: 'M437 104 H748', nodes: ['mar', 'ram'] },
  'ram-mdr': { bus: 'data', line: 'M748 130 H730 V206 H695', nodes: ['ram', 'mdr'] },
  'mdr-ram': { bus: 'data', line: 'M695 231 H720 V144 H748', nodes: ['mdr', 'ram'] },
  'mdr-ir': { bus: 'data', line: 'M550 206 H465', nodes: ['mdr', 'ir'] },
  'increment-pc': { bus: 'address', line: 'M38 486 H25 V169 H94 V144', nodes: ['nextPc', 'pcMux', 'pc'] },
  'ir-decoder': { bus: 'data', line: 'M380 259 V287', nodes: ['ir', 'decoder'] },
  'decoder-control': { bus: 'control', line: 'M473 307 H759', nodes: ['decoder', 'control'] },
  'decoder-registers': { bus: 'control', line: 'M305 315 H224', nodes: ['decoder', 'registers'] },
  'register-a': { bus: 'data', line: 'M224 365 H477 V402 H519', nodes: ['registers', 'alu'] },
  'register-b': { bus: 'data', line: 'M155 398 V434 H312', nodes: ['registers', 'operandMux'] },
  'immediate-mux': { bus: 'data', line: 'M355 363 V416', nodes: ['decoder', 'operandMux'] },
  'mux-alu': { bus: 'data', line: 'M399 434 H528', nodes: ['operandMux', 'alu'] },
  'control-mux': { bus: 'control', line: 'M759 340 H712 V470 H371 V452', nodes: ['control', 'operandMux'] },
  'control-alu': { bus: 'control', line: 'M759 352 H699 V411 H647', nodes: ['control', 'alu'] },
  'control-ram': { bus: 'control', line: 'M870 288 V163', nodes: ['control', 'ram'] },
  'alu-mar': { bus: 'address', line: 'M641 436 H709 V158 H264 V104 H305', nodes: ['alu', 'addressMux', 'mar'] },
  'sp-mar': { bus: 'address', line: 'M170 222 H239 V104 H305', nodes: ['sp', 'addressMux', 'mar'] },
  'registers-mdr': { bus: 'data', line: 'M224 339 H253 V270 H665 V259', nodes: ['registers', 'mdr'] },
  'pc-mdr': { bus: 'data', line: 'M103 66 V33 H622 V182', nodes: ['pc', 'mdr'] },
  'alu-result': { bus: 'data', line: 'M584 468 V490', nodes: ['alu'] },
  'alu-writeback': { bus: 'data', line: 'M530 514 H354', nodes: ['alu', 'writeback'] },
  'mdr-writeback': { bus: 'data', line: 'M610 259 V281 H494 V532 H354', nodes: ['mdr', 'writeback'] },
  'writeback-registers': { bus: 'data', line: 'M270 523 H109 V398', nodes: ['writeback', 'registers'] },
  'result-flags': { bus: 'data', line: 'M638 514 H739 V466 H759', nodes: ['alu', 'flags'] },
  'flags-control': { bus: 'control', line: 'M878 428 V366', nodes: ['flags', 'control'] },
  'decoder-branch': { bus: 'address', line: 'M305 343 H275 V496 H176', nodes: ['decoder', 'nextPc'] },
  'pc-branch': { bus: 'address', line: 'M38 86 H13 V512 H38', nodes: ['pc', 'nextPc'] },
  'branch-pc': { bus: 'address', line: 'M38 523 H19 V160 H94 V144', nodes: ['nextPc', 'pcMux', 'pc'] },
  'mdr-pc': { bus: 'address', line: 'M550 235 H487 V266 H201 V174 H94 V144', nodes: ['mdr', 'pcMux', 'pc'] },
};

const routeEntries = Object.entries(ROUTES);

function startMotion(node: SVGAnimationElement | null) {
  node?.beginElement();
}

export default function Diagram({
  frame, duration, serial, onInspect,
}: {
  frame: SimulatorFrame;
  duration: number;
  serial: string;
  onInspect: (id: NodeId) => void;
}) {
  const { alu, decoded, control } = instructionDetails(frame);
  const transfers = frame.last?.transfers ?? [];
  const active = new Set(transfers.flatMap(({ path }) => ROUTES[path].nodes));
  const activeSignal = Object.entries(control ?? {}).filter(([, enabled]) => enabled === true).length;

  function inspectKey(event: KeyboardEvent<SVGGElement>, id: NodeId) {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    onInspect(id);
  }

  function node(id: NodeId, children: ReactNode) {
    return (
      <g
        className={`diagram-node ${active.has(id) ? 'node-active' : ''}`}
        role="button"
        tabIndex={0}
        aria-label={NODES[id]}
        onClick={() => onInspect(id)}
        onKeyDown={(event) => inspectKey(event, id)}
      >
        <title>Inspeccionar {NODES[id].toLowerCase()}</title>
        {children}
      </g>
    );
  }

  function box(
    id: NodeId, x: number, y: number, width: number, height: number,
    title: string, value: string, caption?: string,
  ) {
    return node(id, <>
      <rect className="node-body" x={x} y={y} width={width} height={height} />
      <rect className="node-titlebar" x={x + 3} y={y + 3} width={width - 6} height="25" />
      <text className="node-title" x={x + 11} y={y + 21}>{title}</text>
      <text className="node-value" x={x + 15} y={y + 49}>{value}</text>
      {caption && <text className="node-caption" x={x + 15} y={y + 69}>{caption}</text>}
    </>);
  }

  function mux(id: NodeId, points: string, x: number, y: number, label: string) {
    return node(id, <>
      <polygon className="node-body mux-body" points={points} />
      <text className="node-mux" x={x} y={y} textAnchor="middle">{label}</text>
    </>);
  }

  return (
    <div className="diagram-scroll">
      <svg className="cpu-diagram" viewBox="0 0 980 555" aria-label="Diagrama interactivo de la CPU EDU-32">
        <defs>
          <pattern id="board-grid" width="18" height="18" patternUnits="userSpaceOnUse">
            <circle cx="1" cy="1" r=".85" fill="#929e96" opacity=".47" />
          </pattern>
        </defs>
        <rect width="980" height="555" fill="url(#board-grid)" />
        <g fill="none" strokeLinejoin="round" aria-hidden="true">
          {routeEntries.map(([id, route]) => (
            <path key={id} className={`diagram-wire bus-${route.bus}`} d={route.line} />
          ))}
          {transfers.map(({ path }) => (
            <path key={path} className={`diagram-wire wire-active bus-${ROUTES[path].bus}`} d={ROUTES[path].line} />
          ))}
        </g>

        <text className="bus-label bus-address" x="546" y="93">DIRECCIONES</text>
        <text className="bus-label bus-control" x="560" y="298">SEÑALES DE CONTROL</text>
        <text className="port-label" x="491" y="395">A</text>
        <text className="port-label" x="491" y="426">B</text>

        {box('pc', 38, 66, 132, 78, 'PC', hex(frame.pc, 4), 'Próxima instrucción')}
        {box('mar', 305, 66, 132, 78, 'MAR', hex(frame.mar, 4), 'Dirección en RAM')}
        {box('sp', 38, 182, 132, 77, 'SP', hex(frame.sp, 4), 'Puntero de pila')}
        {box('ir', 305, 182, 160, 77, 'IR', hex(frame.ir), 'Palabra de instrucción')}
        {box('mdr', 550, 182, 145, 77, 'MDR', hex(frame.mdr), 'Palabra de memoria')}
        {box('ram', 748, 49, 210, 114, 'Memoria RAM', '64 KiB', 'Código · datos · pila')}
        {box('decoder', 305, 287, 168, 76, 'Decodificador', decoded?.mnemonic ?? '—', decoded ? `Formato ${decoded.fmt}` : 'Campos R / I / J')}
        {box('control', 759, 288, 198, 78, 'Unidad de control', control ? `${activeSignal} señales activas` : '—', 'Control por instrucción')}
        {box('nextPc', 38, 474, 138, 64, 'Próximo PC', 'PC + 4 / salto')}
        {mux('addressMux', '216,88 274,93 274,115 216,120', 244, 108, 'MUX')}
        {mux('pcMux', '63,176 72,151 116,151 125,176', 94, 168, 'MUX')}
        {mux('operandMux', '312,416 386,416 399,452 312,452', 354, 438, 'MUX B')}
        {mux('writeback', '270,509 354,509 354,539 270,539', 312, 529, 'MUX WB')}

        {node('registers', <>
          <rect className="node-body" x="38" y="286" width="186" height="112" />
          <rect className="node-titlebar" x="41" y="289" width="180" height="25" />
          <text className="node-title" x="49" y="307">Banco de registros</text>
          <text className="node-caption" x="53" y="331">R0–R15 · 32 bits</text>
          <line className="node-divider" x1="53" x2="209" y1="343" y2="343" />
          <text className="node-caption" x="53" y="367">R1</text>
          <text className="node-value register-value" x="77" y="367">{frame.registers[1] | 0}</text>
          <text className="node-caption" x="126" y="367">R2</text>
          <text className="node-value register-value" x="151" y="367">{frame.registers[2] | 0}</text>
          <text className="node-caption" x="53" y="385">Argumento</text>
          <text className="node-caption" x="126" y="385">Resultado</text>
        </>)}

        {node('alu', <>
          <path className="node-body alu-body" d="M510 381 H564 L584 398 L604 381 H657 L629 468 H539 Z" />
          <text className="node-title" x="584" y="425" textAnchor="middle">ALU</text>
          <text className="node-value" x="584" y="447" textAnchor="middle">{alu?.op ?? '—'}</text>
        </>)}
        <g aria-label="Resultado de ALU">
          <rect className="node-body result-body" x="530" y="490" width="108" height="49" />
          <text className="node-caption" x="584" y="507" textAnchor="middle">Resultado ALU</text>
          <text className="node-value result-value" x="584" y="527" textAnchor="middle">{alu ? hex(alu.result) : '—'}</text>
        </g>

        {node('flags', <>
          <rect className="node-body" x="759" y="428" width="198" height="73" />
          <rect className="node-titlebar" x="762" y="431" width="192" height="25" />
          <text className="node-title" x="770" y="449">Banderas</text>
          {FLAG_ORDER.map((flag, index) => (
            <text key={flag} className={`node-caption ${frame.flags[flag] ? 'flag-set' : ''}`} x={775 + index * 43} y="480">
              {flag} {Number(frame.flags[flag])}
            </text>
          ))}
        </>)}

        <g aria-hidden="true" pointerEvents="none" key={serial}>
          {transfers.map(({ path }) => {
            const route = ROUTES[path];
            return (
              <circle key={path} className={`bus-pulse bus-${route.bus}`} r="4.5">
                <animateMotion ref={startMotion} path={route.line} begin="indefinite" dur={`${Math.max(duration * .88, 70)}ms`} fill="freeze" />
              </circle>
            );
          })}
        </g>
      </svg>
    </div>
  );
}
