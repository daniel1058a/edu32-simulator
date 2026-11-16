/**
 * RAM del simulador (AGENTS.md §3): 128 palabras de 16 bits con direcciones en bytes
 * pares (0, 2, …, 254). La pila crece hacia abajo desde la última dirección par.
 *
 * Todo acceso fuera de rango o desalineado lanza `CpuFault`.
 *
 * TODO(pregunta): las particiones por proceso (`base`/`limite`, §7) son de la fase 5;
 * todavía no se comprueban aquí.
 */

import { CpuFault } from './fault';
import { WORD_BYTES, WORD_MASK } from './isa';

/** Palabras de RAM: 128 (direcciones 0 a 254, siempre pares). */
export const RAM_WORDS = 128;
/** Bytes de la RAM: 256. */
export const RAM_SIZE_BYTES = RAM_WORDS * WORD_BYTES;
/** Última dirección par de la RAM: 254. */
export const RAM_LAST_ADDRESS = RAM_SIZE_BYTES - WORD_BYTES;

/** Comprueba una dirección de byte y devuelve su índice de palabra. */
function indexOf(address: number): number {
  if (!Number.isInteger(address) || address < 0 || address > RAM_LAST_ADDRESS) {
    throw new CpuFault(
      'ADDRESS_OUT_OF_RANGE',
      `Dirección fuera de rango (0-${RAM_LAST_ADDRESS}): ${address}`,
    );
  }
  if (address % WORD_BYTES !== 0) {
    throw new CpuFault(
      'ADDRESS_MISALIGNED',
      `Dirección no alineada, debe ser par: ${address}`,
    );
  }
  return address / WORD_BYTES;
}

/** Memoria RAM de 128 palabras direccionables por byte par. */
export class Memory {
  private readonly cells: number[];

  constructor() {
    this.cells = new Array<number>(RAM_WORDS).fill(0);
  }

  /** Lee la palabra de una dirección par. */
  read(address: number): number {
    return this.cells[indexOf(address)];
  }

  /** Escribe una palabra (recortada a 16 bits) en una dirección par. */
  write(address: number, value: number): void {
    this.cells[indexOf(address)] = value & WORD_MASK;
  }

  /** Deja la RAM a cero. */
  clear(): void {
    this.cells.fill(0);
  }

  /** Carga palabras consecutivas a partir de una dirección. */
  load(words: readonly number[], startAddress = 0): void {
    words.forEach((word, position) => {
      this.write(startAddress + position * WORD_BYTES, word);
    });
  }

  /** Vista de solo lectura de las 128 palabras. */
  get words(): readonly number[] {
    return this.cells;
  }
}
