import { useEffect, useRef } from 'react';
import type { ComponentId, DatapathState, FlowStage, WireId } from '../../types/datapath';

export interface CpuDatapathProps {
  state: DatapathState;
  onFlowEnd?: () => void;
  speed?: number;
}

function fmt(value: number, binaryMode: boolean, bits = 16): string {
  if (!binaryMode) return String(value);
  return value.toString(2).padStart(bits, '0');
}

type WireKind = 'cyan' | 'yellow' | 'pink' | 'bus-data' | 'bus-addr' | 'bus-ctrl';

const wireKind: Record<WireId, WireKind> = {
  'data-main-a': 'cyan',
  'data-main-b': 'cyan',
  'data-main-c': 'cyan',
  'data-left-a': 'cyan',
  'data-left-b': 'cyan',
  'data-to-ir': 'cyan',
  'data-to-mux': 'cyan',
  'ir-to-addr-node': 'cyan',
  'node-to-mux': 'cyan',
  'ir-to-cu': 'cyan',
  'data-to-alu-a': 'cyan',
  'mux-to-alu-b': 'cyan',
  'alu-to-acc': 'cyan',
  'alu-to-sw': 'cyan',
  'pc-to-addr': 'yellow',
  'pc-to-inc': 'yellow',
  'inc-to-addr': 'yellow',
  'addr-line-a': 'yellow',
  'addr-line-b': 'yellow',
  'addr-line-c': 'yellow',
  'cu-to-mux': 'pink',
  'cu-to-alu': 'pink',
  'cu-to-ctrl': 'pink',
  'bus-data-out': 'bus-data',
  'bus-addr-out': 'bus-addr',
  'bus-ctrl-out': 'bus-ctrl',
};

const strokeOf: Record<WireKind, string> = {
  cyan: '#00ffff',
  yellow: '#ffff00',
  pink: '#ff8080',
  'bus-data': '#0000ff',
  'bus-addr': '#ff8000',
  'bus-ctrl': '#ff0000',
};

export const WIRE_PATHS: Record<WireId, string> = {
  'data-main-a': 'M107 97 H308',
  'data-main-b': 'M308 97 H627',
  'data-main-c': 'M627 97 H895',
  'data-left-a': 'M107 97 V464',
  'data-left-b': 'M107 464 V738 H386',
  'data-to-ir': 'M308 97 V177',
  'data-to-mux': 'M627 97 V346',
  'ir-to-addr-node': 'M368 213 V296 H567',
  'node-to-mux': 'M567 296 V346',
  'ir-to-cu': 'M248 213 V334',
  'data-to-alu-a': 'M107 464 H379 V514',
  'mux-to-alu-b': 'M597 393 V514',
  'alu-to-acc': 'M489 643 V718',
  'alu-to-sw': 'M628 583 H778 V718',
  'pc-to-addr': 'M741 160 H703 V296',
  'pc-to-inc': 'M799 177 V213',
  'inc-to-addr': 'M799 249 V296',
  'addr-line-a': 'M567 296 H703',
  'addr-line-b': 'M703 296 H799',
  'addr-line-c': 'M799 296 H895',
  'cu-to-mux': 'M319 372 H546',
  'cu-to-alu': 'M215 405 V583 H349',
  'cu-to-ctrl': 'M281 405 V440 H895',
  'bus-data-out': 'M895 97 H1268',
  'bus-addr-out': 'M895 296 H1268',
  'bus-ctrl-out': 'M895 440 H1268',
};

export const ALL_WIRES = Object.keys(WIRE_PATHS) as WireId[];

function blinkElement(el: Element | null) {
  if (!el) return;
  if (el instanceof HTMLElement) {
    el.animate([{ backgroundColor: '#39ff14', offset: 0.35 }], { duration: 450, easing: 'ease-out' });
  } else if ('animate' in el) {
    (el as SVGElement).animate([{ fill: '#39ff14', offset: 0.35 }], { duration: 450, easing: 'ease-out' });
  }
}

function blinkTargets(targets: ComponentId[] | undefined, svgRoot: SVGSVGElement | null, currentPc: number) {
  if (!targets || targets.length === 0) return;
  for (const t of targets) {
    if (t === 'ram-row') {
      const row = document.querySelector(`[data-ram-row="${currentPc}"]`);
      blinkElement(row);
    } else if (t === 'ram-panel') {
      const panel = document.querySelector('[data-ram-panel="true"]');
      blinkElement(panel);
    } else if (svgRoot) {
      const el = svgRoot.querySelector(`#${t}`);
      blinkElement(el);
    }
  }
}

export default function CpuDatapath({ state, onFlowEnd, speed = 1 }: CpuDatapathProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const packetLayerRef = useRef<SVGGElement | null>(null);
  const pathRefs = useRef<Record<string, SVGPathElement | null>>({});
  const rafRef = useRef<number | null>(null);
  const activeFlowIdRef = useRef<number>(-1);

  useEffect(() => {
    const flowId = state.flowId;
    const prev = activeFlowIdRef.current;
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    // limpiar paquetes previos
    if (packetLayerRef.current) packetLayerRef.current.innerHTML = '';

    if (!state.animations || !state.flow || state.flow.length === 0) {
      if (typeof onFlowEnd === 'function' && flowId !== prev) onFlowEnd();
      activeFlowIdRef.current = flowId;
      return;
    }

    activeFlowIdRef.current = flowId;
    const speedFactor = Math.max(0.1, speed || 1);
    const pxPerSec = 450 * speedFactor;
    const stages: FlowStage[] = state.flow;
    let cancelled = false;

    const runStage = (stageIndex: number) => {
      if (cancelled || activeFlowIdRef.current !== flowId) return;
      if (stageIndex >= stages.length) {
        if (typeof onFlowEnd === 'function') onFlowEnd();
        return;
      }
      const stage = stages[stageIndex];
      if (!stage || stage.length === 0) {
        runStage(stageIndex + 1);
        return;
      }
      let finished = 0;
      const total = stage.length;

      stage.forEach((lane) => {
        const segments = lane.segments || [];
        const lengths: number[] = [];
        const paths: SVGPathElement[] = [];
        for (const s of segments) {
          const p = pathRefs.current[s.wire];
          if (!p) {
            lengths.push(0);
            paths.push(null as unknown as SVGPathElement);
          } else {
            lengths.push(p.getTotalLength());
            paths.push(p);
          }
        }
        const totalLen = lengths.reduce((a, b) => a + b, 0);
        const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
        rect.setAttribute('width', '12');
        rect.setAttribute('height', '12');
        rect.setAttribute('fill', '#00ff00');
        rect.setAttribute('stroke', '#006400');
        rect.setAttribute('stroke-width', '1');
        rect.setAttribute('pointer-events', 'none');
        rect.setAttribute('x', '-100');
        rect.setAttribute('y', '-100');
        packetLayerRef.current?.appendChild(rect);

        if (totalLen <= 0 || paths.some((p) => !p)) {
          blinkTargets(lane.arrive, svgRef.current, state.pc);
          rect.remove();
          finished += 1;
          if (finished === total) runStage(stageIndex + 1);
          return;
        }

        let start: number | null = null;
        const stepFrame = (ts: number) => {
          if (cancelled || activeFlowIdRef.current !== flowId) {
            rect.remove();
            return;
          }
          if (start === null) start = ts;
          const elapsed = (ts - start) / 1000;
          let s = elapsed * pxPerSec;
          if (s >= totalLen) s = totalLen;
          // localizar segmento
          let acc = 0;
          let segIndex = 0;
          let local = s;
          for (let i = 0; i < lengths.length; i++) {
            const L = lengths[i]!;
            if (local <= L || i === lengths.length - 1) {
              segIndex = i;
              break;
            }
            local -= L;
            acc += L;
          }
          const segInfo = segments[segIndex]!;
          const p = paths[segIndex]!;
          const L = lengths[segIndex]!;
          const along = Math.max(0, Math.min(L, s - lengths.slice(0, segIndex).reduce((a, b) => a + b, 0)));
          const dist = segInfo.reverse ? L - along : along;
          const pt = p.getPointAtLength(dist);
          rect.setAttribute('x', String(pt.x - 6));
          rect.setAttribute('y', String(pt.y - 6));

          if (s >= totalLen) {
            blinkTargets(lane.arrive, svgRef.current, state.pc);
            rect.remove();
            finished += 1;
            if (finished === total) runStage(stageIndex + 1);
            return;
          }
          rafRef.current = requestAnimationFrame(stepFrame);
        };
        rafRef.current = requestAnimationFrame(stepFrame);
      });
    };

    runStage(0);

    return () => {
      cancelled = true;
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      if (packetLayerRef.current) packetLayerRef.current.innerHTML = '';
    };
  }, [state.flowId, state.flow, state.animations, speed, state.pc, onFlowEnd]);

  return (
    <section className="text-gray-900">
      <svg
        ref={svgRef}
        viewBox="40 0 1240 830"
        className="h-auto w-full"
        role="img"
        aria-label="Datapath de la CPU"
        fontFamily="Arial, Helvetica, sans-serif"
      >
        <style>{`
          .lbl{font-weight:bold;font-size:18px;fill:#000}
          .val{font-family:Consolas,Menlo,monospace;font-size:16px;fill:#000;text-anchor:middle}
          .busl{font-weight:bold;font-size:16px}
          .box{fill:#e0e0e0;stroke:#333;stroke-width:1.5}
        `}</style>

        <text className="lbl" x="477" y="48" fontSize="30" textAnchor="middle" style={{ fontSize: 30 }}>CPU</text>
        <rect x="55" y="56" width="840" height="745" rx="42" fill="#c0c0c0" stroke="#000" strokeWidth="1.5" />

        <g id="wires">
          {ALL_WIRES.map((id) => (
            <path
              key={id}
              id={id}
              data-wire={id}
              ref={(el) => { pathRefs.current[id] = el; }}
              d={WIRE_PATHS[id]}
              fill="none"
              stroke={strokeOf[wireKind[id]]}
              strokeWidth={5}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ))}
        </g>

        <text className="busl" x="1017" y="86" fill="#0000ff">DATA BUS</text>
        <text className="busl" x="1001" y="284" fill="#ff8000">ADDRESS BUS</text>
        <text className="busl" x="1002" y="428" fill="#ff0000">CONTROL BUS</text>

        {/* IR */}
        <text className="lbl" x="200" y="166">IR</text>
        <rect id="box-ir" className="box" x="187" y="177" width="240" height="36" rx="6" />
        <text id="val-ir" className="val" x="247" y="200">{state.ir}</text>

        {/* PC y +2 */}
        <text className="lbl" x="742" y="130">PC</text>
        <rect id="box-pc" className="box" x="741" y="141" width="120" height="36" rx="6" />
        <text id="val-pc" className="val" x="801" y="164">{fmt(state.pc, state.binaryMode)}</text>
        <rect id="box-inc" className="box" x="741" y="213" width="120" height="36" rx="6" />
        <text className="val" x="801" y="236">+2</text>

        {/* Unidad de control */}
        <rect id="box-cu" className="box" x="175" y="334" width="144" height="71" rx="8" />
        <text className="lbl" x="247" y="365" textAnchor="middle">Control Unit /</text>
        <text className="lbl" x="247" y="389" textAnchor="middle">Decoder</text>

        {/* MUX */}
        <polygon id="box-mux" className="box" points="538,346 654,346 640,393 553,393" />
        <text className="lbl" x="596" y="377" textAnchor="middle">MUX</text>

        {/* ALU */}
        <text className="lbl" x="488" y="503" textAnchor="middle">ALU</text>
        <polygon id="box-alu" className="box" points="308,514 467,514 488,540 509,514 668,514 593,643 385,643" />
        <text id="val-alu-a" className="val" x="415" y="563">{fmt(state.aluA, state.binaryMode)}</text>
        <text id="val-alu-b" className="val" x="560" y="563">{fmt(state.aluB, state.binaryMode)}</text>
        <text id="val-alu-op" className="val" x="488" y="615" fontSize="13" style={{ fontSize: 13 }}>{state.aluOp}</text>

        {/* ACC */}
        <text className="lbl" x="388" y="708">ACC</text>
        <rect id="box-acc" className="box" x="386" y="718" width="204" height="36" rx="6" />
        <text id="val-acc" className="val" x="488" y="741">{fmt(state.acc, state.binaryMode)}</text>

        {/* SW */}
        <text className="lbl" x="705" y="708">SW</text>
        <g id="box-sw">
          <rect id="sw-z" className="box" x="705" y="718" width="36" height="36" rx="4" />
          <rect id="sw-n" className="box" x="741" y="718" width="36" height="36" />
          <rect id="sw-c" className="box" x="777" y="718" width="36" height="36" />
          <rect id="sw-v" className="box" x="813" y="718" width="36" height="36" rx="4" />
        </g>
        <text id="val-z" className="val" x="723" y="741">{state.sw.z}</text>
        <text id="val-n" className="val" x="759" y="741">{state.sw.n}</text>
        <text id="val-c" className="val" x="795" y="741">{state.sw.c}</text>
        <text id="val-v" className="val" x="831" y="741">{state.sw.v}</text>
        <text className="lbl" x="723" y="775" textAnchor="middle">Z</text>
        <text className="lbl" x="759" y="775" textAnchor="middle">N</text>
        <text className="lbl" x="795" y="775" textAnchor="middle">C</text>
        <text className="lbl" x="831" y="775" textAnchor="middle">V</text>

        <g id="packet-layer" ref={packetLayerRef} />
      </svg>
    </section>
  );
}
