/**
 * Memoria RAM del simulador (AGENTS.md §3).
 *
 * TODO(pregunta): falta decidir la API (lectura/escritura, comprobación de rango,
 * particiones de procesos). Se implementa en su fase.
 */

/** Palabras de RAM: 128 (direcciones 0 a 254, siempre pares). */
export const RAM_WORDS = 128;
/** Dirección de la última palabra par de la RAM. */
export const RAM_LAST_ADDRESS = (RAM_WORDS - 1) * 2;

export {};
