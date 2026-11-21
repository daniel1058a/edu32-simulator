# Contexto técnico de EDU-32

EDU-32 es un simulador web educativo. El modo predeterminado modela una CPU entera de 32 bits con una ISA propia inspirada en RISC. La opción `?modo=acumulador` abre el simulador anterior de 16 bits. Cada modo conserva su propia arquitectura, ensamblador y visualización.

## Decisiones arquitectónicas

| Tema | Decisión del MVP |
|---|---|
| ISA | 36 instrucciones reales de 32 bits en formatos R, I y J. `LI`, `INC`, `DEC` y `CLR` se expanden en el ensamblador. EDU-32 tiene opcodes y binarios propios. |
| Estado | R0–R15, PC, SP, IR, MAR, MDR y FLAGS. R0 siempre vale cero. El PC secuencial avanza cuatro bytes. |
| Memoria | RAM unificada de 64 KiB, direccionada por byte, *little-endian*. Palabras alineadas a cuatro bytes. Código desde `0x0000`, datos desde `0x4000` y pila descendente con SP inicial en `0x10000`. |
| Ejecución | Una instrucción en curso pasa por FETCH, DECODE, EXECUTE y WRITEBACK. Las escrituras a RAM suceden en E3. W1 confirma las escrituras pendientes a registros, banderas y PC. |
| Contrato de presentación | Cada llamada a `CPU.stepMicro()` devuelve un `MicroTrace`. La vista captura el estado posterior, resalta rutas emitidas por el motor y conserva los detalles de la instrucción en curso. |
| Interfaz | SVG y CSS con estética de escritorio de los años noventa. La animación de ruta y el temporizador representan el avance didáctico. La preferencia de movimiento reducido conserva el resaltado estático. |

La [ISA](docs/ISA.md) define formatos y semántica. La [microarquitectura](docs/MICROARCHITECTURE.md) describe los micropasos y el [informe del MVP](docs/MVP.md) documenta el código y su validación.

## Estructura y punto de partida

- `src/core/edu32/` contiene el ensamblador, la ISA y la CPU de 32 bits en TypeScript puro.
- `src/components/edu32/` contiene la aplicación React, el adaptador de estado, el SVG, el editor y los inspectores.
- `src/core/edu32/__tests__/` y `tests/edu32-microsteps.test.ts` verifican la codificación, la ejecución y las transferencias del motor.
- `src/examples/edu32-factorial.asm` es el programa precargado. Debe finalizar tras 25 instrucciones con R2 = 120 (`0x00000078`) y PC = `0x0020`.
- `src/App.tsx`, `src/state/CPUContext.tsx`, los adaptadores de 16 bits y `src/components/datapath/` pertenecen al modo de acumulador. Este último directorio está congelado.

## Desarrollo y publicación

Usa React 18, TypeScript estricto, Vite, Tailwind CSS y Vitest. Ejecuta `npm ci`, `npm run typecheck`, `npm test` y `npm run build`. Si cambias el núcleo, prueba el comportamiento con Vitest. Reproduce el factorial en el navegador cuando un cambio afecte las trazas o su representación.

`main` contiene las versiones estables. `develop` parte de la versión estable del MVP y recibe futuras implementaciones. La etiqueta anotada `v0.1.0-mvp` identifica el commit publicado del MVP. Antes de publicar, comprueba las referencias de origin y usa actualizaciones de avance rápido. Conserva las etiquetas publicadas y los cambios remotos.

El [roadmap](docs/ROADMAP.md) recoge propuestas para el siguiente ciclo.
