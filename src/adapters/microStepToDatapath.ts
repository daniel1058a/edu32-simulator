import type { MicroStepEvent } from '../core/cpu';
import type { DatapathState } from '../types/datapath';
import { buildFlow } from './buildFlow';

let flowCounter = 0;

/**
 * Convierte un evento de micropaso del núcleo en el estado que consume la UI del datapath.
 * Vive fuera de `src/components/datapath/`.
 */
export function microStepToDatapath(
  step: MicroStepEvent,
  options: { binaryMode: boolean; animations: boolean },
): DatapathState {
  const { snapshot } = step;
  flowCounter += 1;

  return {
    pc: snapshot.pc,
    ir: snapshot.irText,
    acc: snapshot.acc,
    sw: { ...snapshot.sw },
    aluA: step.aluA,
    aluB: step.aluB,
    aluOp: step.aluOp,
    controlSignals: [...step.controlSignals],
    activeBuses: [...step.activeBuses],
    flow: buildFlow(step),
    flowId: flowCounter,
    binaryMode: options.binaryMode,
    animations: options.animations,
  };
}
