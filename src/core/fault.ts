/**
 * Errores de ejecución del motor (AGENTS.md §3).
 *
 * El núcleo lanza siempre `CpuFault`, nunca excepciones sueltas. Vive en su propio
 * módulo porque lo necesitan `alu.ts`, `memory.ts` y `cpu.ts` (y así se evita que
 * se importen en círculo).
 *
 * TODO(pregunta): AGENTS.md §8 no lista este archivo; se añadió para no crear un
 * ciclo de imports entre alu/memory/cpu. Si prefieres que viva en `isa.ts`, se mueve.
 */

/** Códigos de error de ejecución (§3). */
export type CpuFaultCode =
  | 'DIV_BY_ZERO'
  | 'INVALID_OPCODE'
  | 'ADDRESS_OUT_OF_RANGE'
  | 'ADDRESS_MISALIGNED'
  | 'STACK_OVERFLOW'
  | 'STACK_UNDERFLOW';

/** Error de ejecución de la CPU. */
export class CpuFault extends Error {
  readonly code: CpuFaultCode;

  constructor(code: CpuFaultCode, message: string) {
    super(message);
    this.name = 'CpuFault';
    this.code = code;
  }
}
