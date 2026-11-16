import type { MicroStepEvent } from '../core/cpu';
import type { DatapathState } from '../types/datapath';

/**
 * Convierte un evento de micropaso del núcleo en el estado que consume la UI
 * congelada (AGENTS.md §5). Vive fuera de `src/components/datapath/`.
 */
export function microStepToDatapath(
  step: MicroStepEvent,
  options: { binaryMode: boolean; animations: boolean },
): DatapathState {
  const { snapshot } = step;

  return {
    pc: snapshot.pc,
    ir: snapshot.irText,
    acc: snapshot.acc,
    sw: { ...snapshot.sw },
    aluA: step.aluA,
    aluB: step.aluB,
    aluOp: step.aluOp,
    controlSignals: [...step.controlSignals],
    activeWires: [...step.activeWires],
    activeBuses: [...step.activeBuses],
    binaryMode: options.binaryMode,
    animations: options.animations,
  };
}
