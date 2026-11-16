import type { DatapathState, WireId, BusId } from '../../types/datapath';

export interface CpuDatapathProps {
  state: DatapathState;
}

const COLORS = {
  dataWire: '#06b6d4', // cian
  addrWire: '#eab308', // amarillo
  ctrlWire: '#ec4899', // rosa
  dataBus: '#2563eb', // azul
  addrBus: '#f97316', // naranja
  ctrlBus: '#dc2626', // rojo
  inactive: '#9ca3af',
  panel: '#e5e7eb',
  block: '#f3f4f6',
  text: '#111827',
};

function fmt(value: number, binaryMode: boolean, bits = 16): string {
  if (!binaryMode) return String(value);
  return value.toString(2).padStart(bits, '0');
}

function wireColor(id: WireId): string {
  if (id === 'ir-control') return COLORS.ctrlWire;
  if (id === 'pc-mux' || id === 'mux-address-bus' || id === 'address-bus-ram' || id === 'sp-stack') {
    return COLORS.addrWire;
  }
  return COLORS.dataWire;
}

function busColor(id: BusId): string {
  if (id === 'data') return COLORS.dataBus;
  if (id === 'address') return COLORS.addrBus;
  return COLORS.ctrlBus;
}

function Wire(props: {
  id: WireId;
  d: string;
  active: boolean;
  animations: boolean;
  arrow?: boolean;
}) {
  const base = wireColor(props.id);
  const color = props.active ? base : COLORS.inactive;
  const width = props.active ? 3 : 1.5;
  const opacity = props.active ? 1 : 0.45;
  const marker = props.arrow ? 'url(#arrow)' : undefined;
  return (
    <path
      data-wire={props.id}
      d={props.d}
      fill="none"
      stroke={color}
      strokeWidth={width}
      strokeOpacity={opacity}
      markerEnd={marker}
    >
      {props.active && props.animations ? (
        <animate
          attributeName="stroke-opacity"
          values="1;0.35;1"
          dur="0.8s"
          repeatCount="indefinite"
        />
      ) : null}
    </path>
  );
}

function RegBox(props: {
  x: number;
  y: number;
  w: number;
  h: number;
  label: string;
  value: string;
  sub?: string;
}) {
  return (
    <g>
      <rect x={props.x} y={props.y} width={props.w} height={props.h} rx={6} fill={COLORS.block} stroke="#374151" />
      <text x={props.x + props.w / 2} y={props.y + 16} textAnchor="middle" fontSize={12} fontWeight="bold" fill={COLORS.text}>
        {props.label}
      </text>
      <text x={props.x + props.w / 2} y={props.y + 36} textAnchor="middle" fontSize={12} fontFamily="monospace" fill={COLORS.text}>
        {props.value}
      </text>
      {props.sub ? (
        <text x={props.x + props.w / 2} y={props.y + 52} textAnchor="middle" fontSize={10} fill="#4b5563">
          {props.sub}
        </text>
      ) : null}
    </g>
  );
}

export default function CpuDatapath({ state }: CpuDatapathProps) {
  const activeWireSet = new Set(state.activeWires);
  const activeBusSet = new Set(state.activeBuses);
  const w = (id: WireId) => activeWireSet.has(id);
  const b = (id: BusId) => activeBusSet.has(id);
  const anim = state.animations;

  const busStroke = (id: BusId) => (b(id) ? busColor(id) : COLORS.inactive);
  const busW = (id: BusId) => (b(id) ? 7 : 4);
  const busOp = (id: BusId) => (b(id) ? 1 : 0.35);

  return (
    <section className="rounded-xl bg-gray-200 p-3 text-gray-900">
      <h2 className="mb-2 text-lg font-bold">CPU</h2>
      <svg
        viewBox="0 0 900 520"
        className="h-auto w-full"
        role="img"
        aria-label="Datapath de la CPU"
      >
        <defs>
          <marker id="arrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto" markerUnits="strokeWidth">
            <path d="M0,0 L8,4 L0,8 Z" fill="context-stroke" />
          </marker>
        </defs>

        {/* Buses hacia la RAM */}
        <g>
          <line data-bus="address" x1="760" y1="40" x2="760" y2="480" stroke={busStroke('address')} strokeWidth={busW('address')} strokeOpacity={busOp('address')} />
          <text x="772" y="260" fontSize={12} fontWeight="bold" fill={busColor('address')} transform="rotate(90 772 260)">ADDRESS BUS</text>
          {b('address') && anim ? (
            <animate xlinkHref="#addrPulse" attributeName="opacity" values="1;0.4;1" dur="0.8s" repeatCount="indefinite" />
          ) : null}
          <line data-bus="data" x1="810" y1="40" x2="810" y2="480" stroke={busStroke('data')} strokeWidth={busW('data')} strokeOpacity={busOp('data')} />
          <text x="822" y="260" fontSize={12} fontWeight="bold" fill={busColor('data')} transform="rotate(90 822 260)">DATA BUS</text>
          <line data-bus="control" x1="860" y1="40" x2="860" y2="480" stroke={busStroke('control')} strokeWidth={busW('control')} strokeOpacity={busOp('control')} />
          <text x="872" y="260" fontSize={12} fontWeight="bold" fill={busColor('control')} transform="rotate(90 872 260)">CONTROL BUS</text>
        </g>

        {/* Registros y bloques */}
        <RegBox x={40} y={30} w={140} h={60} label="IR" value={state.ir} sub="Instrucción" />
        <g>
          <RegBox x={220} y={30} w={120} h={60} label="PC" value={fmt(state.pc, state.binaryMode)} />
          <text x={350} y={55} fontSize={11} fill="#374151">+2</text>
          <line x1={342} y1={60} x2={370} y2={60} stroke="#374151" strokeWidth={1.5} markerEnd="url(#arrow)" />
          <text x={375} y={64} fontSize={10} fill="#374151">PC ← PC+2</text>
        </g>

        {/* Unidad de control / decodificador */}
        <g>
          <rect x={40} y={130} width={200} height={80} rx={8} fill={COLORS.block} stroke="#374151" />
          <text x={140} y={155} textAnchor="middle" fontSize={12} fontWeight="bold" fill={COLORS.text}>Unidad de control</text>
          <text x={140} y={172} textAnchor="middle" fontSize={11} fill={COLORS.text}>Decodificador</text>
          <text x={140} y={195} textAnchor="middle" fontSize={10} fontFamily="monospace" fill="#374151">
            {state.controlSignals.length ? state.controlSignals.join(', ') : '—'}
          </text>
        </g>

        {/* MUX */}
        <g>
          <polygon points="280,260 360,230 360,330 280,300" fill={COLORS.block} stroke="#374151" />
          <text x={320} y={285} textAnchor="middle" fontSize={12} fontWeight="bold" fill={COLORS.text}>MUX</text>
        </g>

        {/* ALU en trapecio */}
        <g>
          <polygon points="420,230 620,200 620,360 420,330" fill={COLORS.block} stroke="#374151" />
          <text x={520} y={255} textAnchor="middle" fontSize={14} fontWeight="bold" fill={COLORS.text}>ALU</text>
          <text x={520} y={275} textAnchor="middle" fontSize={11} fill="#374151">{state.aluOp}</text>
          <text x={455} y={245} fontSize={10} fill="#374151">A: {fmt(state.aluA, state.binaryMode)}</text>
          <text x={455} y={325} fontSize={10} fill="#374151">B: {fmt(state.aluB, state.binaryMode)}</text>
        </g>

        {/* ACC */}
        <RegBox x={430} y={390} w={160} h={70} label="ACC" value={fmt(state.acc, state.binaryMode)} sub="Acumulador" />

        {/* SW */}
        <g>
          <rect x={250} y={390} width={150} height={90} rx={6} fill={COLORS.block} stroke="#374151" />
          <text x={325} y={410} textAnchor="middle" fontSize={12} fontWeight="bold" fill={COLORS.text}>SW</text>
          <text x={325} y={426} textAnchor="middle" fontSize={10} fill="#374151">Palabra de estado</text>
          {(['z', 'n', 'c', 'v'] as const).map((f, i) => (
            <g key={f} transform={`translate(${265 + i * 34}, 438)`}>
              <rect x={0} y={0} width={28} height={28} rx={4} fill={state.sw[f] ? '#86efac' : '#fff'} stroke="#374151" />
              <text x={14} y={12} textAnchor="middle" fontSize={10} fontWeight="bold" fill={COLORS.text}>{f.toUpperCase()}</text>
              <text x={14} y={24} textAnchor="middle" fontSize={11} fontFamily="monospace" fill={COLORS.text}>{state.sw[f]}</text>
            </g>
          ))}
        </g>

        {/* Cables */}
        <g>
          {/* PC -> MUX (dirección) */}
          <Wire id="pc-mux" d="M280,90 L280,230" active={w('pc-mux')} animations={anim} arrow />
          {/* MUX -> bus direcciones */}
          <Wire id="mux-address-bus" d="M360,280 L760,280" active={w('mux-address-bus')} animations={anim} arrow />
          {/* bus direcciones -> RAM */}
          <Wire id="address-bus-ram" d="M760,280 L760,280" active={w('address-bus-ram')} animations={anim} />
          {/* RAM -> bus datos */}
          <Wire id="ram-data-bus" d="M810,320 L810,320" active={w('ram-data-bus')} animations={anim} />
          {/* bus datos -> MDR (representado como segmento hacia IR/ALU) */}
          <Wire id="data-bus-mdr" d="M810,150 L620,150" active={w('data-bus-mdr')} animations={anim} arrow />
          <Wire id="mdr-data-bus" d="M620,150 L620,230" active={w('mdr-data-bus')} animations={anim} arrow />
          {/* datos -> IR */}
          <Wire id="data-bus-ir" d="M620,150 L180,150 L180,60" active={w('data-bus-ir')} animations={anim} arrow />
          {/* IR -> control */}
          <Wire id="ir-control" d="M110,90 L110,130" active={w('ir-control')} animations={anim} arrow />
          {/* datos -> ALU B */}
          <Wire id="data-bus-alu" d="M810,300 L620,300" active={w('data-bus-alu')} animations={anim} arrow />
          {/* ALU -> ACC */}
          <Wire id="alu-acc" d="M520,360 L520,390" active={w('alu-acc')} animations={anim} arrow />
          {/* ACC -> bus datos (STA/PUSH) */}
          <Wire id="acc-data-bus" d="M590,425 L810,425" active={w('acc-data-bus')} animations={anim} arrow />
          {/* ACC -> SW feedback */}
          <Wire id="acc-sw" d="M430,425 L400,425" active={w('acc-sw')} animations={anim} arrow />
          {/* bus datos -> RAM (escritura) */}
          <Wire id="data-bus-ram" d="M810,425 L810,425" active={w('data-bus-ram')} animations={anim} />
          {/* SP/pila */}
          <Wire id="sp-stack" d="M760,460 L620,460 L620,360" active={w('sp-stack')} animations={anim} arrow />
        </g>

        <text x={40} y={510} fontSize={10} fill="#374151">Cables: datos cian, direcciones amarillo, control rosa. Buses: DATA azul, ADDRESS naranja, CONTROL rojo.</text>
      </svg>
    </section>
  );
}
