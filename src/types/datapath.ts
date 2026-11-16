/**
 * Identificador de un cable del datapath.
 *
 * TODO(pregunta): unión PROVISIONAL. Los identificadores definitivos los fija el
 * componente congelado `src/components/datapath/CpuDatapath.tsx`, que todavía no
 * está en el repositorio. Cuando llegue, hay que alinear esta unión con sus cables.
 */
export type WireId =
  | 'pc-mux'
  | 'mux-address-bus'
  | 'address-bus-ram'
  | 'ram-data-bus'
  | 'data-bus-mdr'
  | 'mdr-data-bus'
  | 'data-bus-ir'
  | 'ir-control'
  | 'data-bus-alu'
  | 'alu-acc'
  | 'acc-data-bus'
  | 'acc-sw'
  | 'data-bus-ram'
  | 'sp-stack';

/** Bus del datapath que puede quedar resaltado en un micropaso. */
export type BusId = 'data' | 'address' | 'control';

/**
 * Contrato de la UI congelada (AGENTS.md §5).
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
  activeWires: WireId[]; // qué cables resaltar en este micropaso
  activeBuses: BusId[];
  binaryMode: boolean;
  animations: boolean;
}
