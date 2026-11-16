import { NO_ALU, type CpuEvent, type MicroStepEvent } from '../core/cpu';
import type { DatapathState } from '../types/datapath';
import { buildFlow } from './buildFlow';

let flowCounter = 0;

function isMicroStep(step: CpuEvent): step is MicroStepEvent {
  return step.kind !== 'CONTEXT_SWITCH';
}

/**
 * Convierte un evento de micropaso del núcleo en el estado que consume la UI del datapath.
 * Vive fuera de `src/components/datapath/`.
 */
export function microStepToDatapath(
  step: CpuEvent,
  options: { binaryMode: boolean; animations: boolean },
): DatapathState {
  const { snapshot } = step;
  flowCounter += 1;

  if (!isMicroStep(step)) {
    return {
      pc: snapshot.pc,
      ir: snapshot.irText,
      acc: snapshot.acc,
      sw: { ...snapshot.sw },
      aluA: 0,
      aluB: 0,
      aluOp: NO_ALU,
      controlSignals: ['CONTEXT_SWITCH'],
      activeBuses: [],
      flow: [],
      flowId: flowCounter,
      binaryMode: options.binaryMode,
      animations: options.animations,
    };
  }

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
