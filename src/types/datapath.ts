/**
 * Identificador de un cable/segmento del datapath (SVG segmentado, un subtrazado por path).
 */
export type WireId =
  | 'data-main-a'
  | 'data-main-b'
  | 'data-main-c'
  | 'data-left-a'
  | 'data-left-b'
  | 'data-to-ir'
  | 'data-to-mux'
  | 'ir-to-addr-node'
  | 'node-to-mux'
  | 'ir-to-cu'
  | 'data-to-alu-a'
  | 'mux-to-alu-b'
  | 'alu-to-acc'
  | 'alu-to-sw'
  | 'pc-to-addr'
  | 'pc-to-inc'
  | 'inc-to-addr'
  | 'addr-line-a'
  | 'addr-line-b'
  | 'addr-line-c'
  | 'cu-to-mux'
  | 'cu-to-alu'
  | 'cu-to-ctrl'
  | 'bus-data-out'
  | 'bus-addr-out'
  | 'bus-ctrl-out';

/** Bus del datapath que puede quedar resaltado (informativo). */
export type BusId = 'data' | 'address' | 'control';

export type ComponentId =
  | 'box-ir'
  | 'box-pc'
  | 'box-cu'
  | 'box-mux'
  | 'box-alu'
  | 'box-acc'
  | 'sw-z'
  | 'sw-n'
  | 'sw-c'
  | 'sw-v'
  | 'ram-row'
  | 'ram-panel';

export interface FlowSegment {
  wire: WireId;
  reverse?: boolean;
}

export interface FlowLane {
  segments: FlowSegment[];
  arrive?: ComponentId[];
}

/** Los lanes de una etapa van en paralelo; las etapas, en secuencia. */
export type FlowStage = FlowLane[];

/**
 * Contrato de la UI del datapath.
 * `CpuDatapath.tsx` recibe SOLO este objeto y se limita a dibujar.
 */
export interface DatapathState {
  pc: number;
  ir: string; // ir = texto simbólico, p. ej. "ADD #5"
  acc: number;
  sw: { z: 0 | 1; n: 0 | 1; c: 0 | 1; v: 0 | 1 };
  aluA: number;
  aluB: number;
  aluOp: string;
  controlSignals: string[]; // p. ej. ["MEM_READ","ALU_ADD","ACC_LOAD"]
  activeBuses: BusId[];
  flow: FlowStage[];
  flowId: number;
  binaryMode: boolean;
  animations: boolean;
}
