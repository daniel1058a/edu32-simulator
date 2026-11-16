import type { MicroStepEvent } from '../core/cpu';
import type { ComponentId, FlowLane, FlowSegment, FlowStage } from '../types/datapath';

const swKeys = ['z', 'n', 'c', 'v'] as const;

function seg(wire: FlowSegment['wire'], reverse = false): FlowSegment {
  return reverse ? { wire, reverse: true } : { wire };
}

function lane(segments: FlowSegment[], arrive: ComponentId[] = []): FlowLane {
  return arrive.length ? { segments, arrive } : { segments };
}

function stage(...lanes: FlowLane[]): FlowStage {
  return lanes;
}

function memoryAccessInstruction(mnemonic: string, mode: string): boolean {
  if (['STA', 'PUSH', 'POP', 'CALL', 'RET'].includes(mnemonic)) return true;
  if (['LDA', 'ADD', 'SUB', 'MUL', 'DIV', 'MOD', 'AND', 'OR', 'XOR', 'SHL', 'SHR', 'SAR', 'ROL', 'ROR', 'CMP'].includes(mnemonic)) {
    return mode === 'direct' || mode === 'indirect';
  }
  return false;
}

function isBranch(mnemonic: string): boolean {
  return ['JMP', 'JZ', 'JNZ', 'JN', 'JC', 'JV'].includes(mnemonic);
}

export function buildFlow(step: MicroStepEvent): FlowStage[] {
  const { id, mnemonic, mode, swBefore, swAfter } = step;

  switch (id) {
    case 'F1':
      return [
        stage(
          lane(
            [seg('pc-to-addr'), seg('addr-line-b'), seg('addr-line-c'), seg('bus-addr-out')],
            ['ram-row'],
          ),
        ),
      ];

    case 'F2':
      return [
        stage(
          lane(
            [seg('bus-data-out', true), seg('data-main-c', true), seg('data-main-b', true), seg('data-to-ir')],
            ['box-ir'],
          ),
          lane(
            [seg('pc-to-inc'), seg('inc-to-addr'), seg('addr-line-b', true), seg('pc-to-addr', true)],
            ['box-pc'],
          ),
        ),
      ];

    case 'D1': {
      const lanes: FlowLane[] = [
        lane([seg('cu-to-mux')], ['box-mux']),
        lane([seg('cu-to-alu')], ['box-alu']),
      ];
      if (memoryAccessInstruction(mnemonic, mode)) {
        lanes.push(lane([seg('cu-to-ctrl'), seg('bus-ctrl-out')], ['ram-panel']));
      }
      return [stage(lane([seg('ir-to-cu')], ['box-cu'])), stage(...lanes)];
    }

    case 'E1': {
      if (mode === 'immediate') {
        return [
          stage(lane([seg('ir-to-addr-node'), seg('node-to-mux')], ['box-mux'])),
          stage(
            lane([seg('mux-to-alu-b')], ['box-alu']),
            lane([seg('data-left-b', true), seg('data-to-alu-a')], ['box-alu']),
          ),
        ];
      }
      // Operando en memoria (directo/indirecto) o lectura de pila (POP)
      return [
        stage(
          lane(
            [seg('ir-to-addr-node'), seg('addr-line-a'), seg('addr-line-b'), seg('addr-line-c'), seg('bus-addr-out')],
            ['ram-row'],
          ),
        ),
        stage(
          lane([seg('bus-data-out', true), seg('data-main-c', true), seg('data-to-mux')], ['box-mux']),
        ),
        stage(
          lane([seg('mux-to-alu-b')], ['box-alu']),
          lane([seg('data-left-b', true), seg('data-to-alu-a')], ['box-alu']),
        ),
      ];
    }

    case 'E2': {
      const changed: ComponentId[] = [];
      for (const k of swKeys) {
        if (swBefore[k] !== swAfter[k]) changed.push(`sw-${k}` as ComponentId);
      }
      return [stage(lane([seg('alu-to-sw')], changed))];
    }

    case 'W1': {
      if (isBranch(mnemonic) || mnemonic === 'JMP') {
        return [
          stage(lane([seg('ir-to-addr-node'), seg('addr-line-a'), seg('pc-to-addr', true)], ['box-pc'])),
        ];
      }
      if (mnemonic === 'STA' || mnemonic === 'PUSH') {
        return [
          stage(
            lane(
              [seg('data-left-b', true), seg('data-left-a', true), seg('data-main-a'), seg('data-main-b'), seg('data-main-c'), seg('bus-data-out')],
              ['ram-row'],
            ),
            lane(
              [seg('ir-to-addr-node'), seg('addr-line-a'), seg('addr-line-b'), seg('addr-line-c'), seg('bus-addr-out')],
              ['ram-row'],
            ),
          ),
        ];
      }
      if (mnemonic === 'CALL') {
        return [
          stage(
            lane([seg('bus-data-out')], ['ram-row']),
            lane([seg('ir-to-addr-node'), seg('addr-line-a'), seg('addr-line-b'), seg('addr-line-c'), seg('bus-addr-out')], ['ram-row']),
          ),
          stage(lane([seg('ir-to-addr-node'), seg('addr-line-a'), seg('pc-to-addr', true)], ['box-pc'])),
        ];
      }
      if (mnemonic === 'RET') {
        return [
          stage(
            lane([seg('bus-data-out', true), seg('data-main-c', true), seg('data-main-b', true), seg('data-main-a', true)], ['box-pc']),
          ),
        ];
      }
      if (mnemonic === 'POP') {
        return [stage(lane([seg('alu-to-acc')], ['box-acc']))];
      }
      // Resultado a ACC (LDA, ALU ops, etc.)
      if (mnemonic === 'NOP' || mnemonic === 'HLT') return [];
      return [stage(lane([seg('alu-to-acc')], ['box-acc']))];
    }

    default:
      return [];
  }
}
