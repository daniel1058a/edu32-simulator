# Contexto técnico de EDU-32

EDU-32 es un simulador web educativo. El modo predeterminado modela una CPU entera de 32 bits con una ISA propia inspirada en RISC. La opción `?modo=acumulador` abre el simulador anterior de 16 bits. Cada modo conserva su propia arquitectura, ensamblador y visualización.

## Decisiones arquitectónicas

| Tema | Decisión vigente |
|---|---|
| ISA | 36 instrucciones reales de 32 bits en formatos R, I y J. `LI`, `INC`, `DEC` y `CLR` se expanden en el ensamblador. EDU-32 tiene opcodes y binarios propios. |
| Estado | R0–R15, PC, SP, IR, MAR, MDR y FLAGS. R0 siempre vale cero. El PC secuencial avanza cuatro bytes. |
| Memoria | RAM unificada de 64 KiB, direccionada por byte, *little-endian*. Palabras alineadas a cuatro bytes. Código desde `0x0000`, datos desde `0x4000` y pila descendente con SP inicial en `0x10000`. |
| Ejecución | Una instrucción en curso pasa por FETCH, DECODE, EXECUTE y WRITEBACK. Las escrituras a RAM suceden en E3. W1 confirma las escrituras pendientes a registros, banderas y PC. El retroceso por micropaso restaura registros, memoria, banderas y estado interno. |
| Contrato de presentación | Cada llamada a `CPU.stepMicro()` devuelve un `MicroTrace`. La vista captura el estado posterior, resalta las rutas emitidas por el motor y conserva los detalles de la instrucción en curso. |
| Interfaz | SVG y CSS con estética de escritorio de los años noventa. El datapath muestra seis componentes: PC, RAM, IR, unidad de control, banco de registros y ALU. MAR, MDR, decodificador, multiplexores, próximo PC y banderas se integran visualmente sin nodos propios y sin inspector independiente. Solo se iluminan las conexiones activas. La preferencia de movimiento reducido conserva el resaltado estático. |

## Estado actual

- El programa de inicio es la suma `LI R1,5` · `LI R2,3` · `ADD R3,R1,R2` · `HALT`. El factorial de cinco se conserva como ejemplo secundario y termina tras 25 instrucciones con R2 = 120 (`0x00000078`) y PC = `0x0020`.
- El panel de instrucción muestra el código fuente, la instrucción efectiva, la dirección estable de F1 a W1, la palabra en hexadecimal y binario, los campos R/I/J, la cronología de micropasos, las transferencias y los cambios antes/después.
- Los seis inspectores (PC, RAM, IR, control, registros y ALU) se abren desde el datapath. Escape o **Datapath** vuelven a la vista principal conservando el estado.
- Las vistas de fundamentos digitales (`AluExplorer`, `CircuitExplorer`, `CircuitDiagram`, `circuitObservation` y el motor de circuitos) siguen en el código, pero no están enlazadas desde la navegación principal. No deben eliminarse.

## Estructura y punto de partida

- `src/core/edu32/` contiene el ensamblador, la ISA y la CPU de 32 bits en TypeScript puro.
- `src/components/edu32/` contiene la aplicación React, el adaptador de estado, el SVG, el editor, el panel de instrucción y los inspectores.
- `src/core/edu32/__tests__/` y `tests/edu32-*.test.ts` verifican la codificación, la ejecución, las transferencias y el retroceso del motor.
- `src/examples/edu32-suma.asm` es el ejemplo principal y `src/examples/edu32-factorial.asm` el secundario.
- `src/App.tsx`, `src/state/CPUContext.tsx`, los adaptadores de 16 bits y `src/components/datapath/` pertenecen al modo de acumulador. Este último directorio está congelado.

## Documentación

- [README.md](README.md): descripción, acceso, ejecución local y guía de exposición.
- [docs/ISA.md](docs/ISA.md): especificación normativa de la ISA.
- [docs/MICROARCHITECTURE.md](docs/MICROARCHITECTURE.md): secuencia de micropasos y API del motor.
- [docs/VISUALIZATION.md](docs/VISUALIZATION.md): datapath, controles, paneles e inspectores.
- [docs/EDU32_Documentacion_MVP.docx](docs/EDU32_Documentacion_MVP.docx): documento académico del proyecto.

## Desarrollo y publicación

Usa React 18, TypeScript estricto, Vite, Tailwind CSS y Vitest. Ejecuta `npm ci`, `npm run typecheck`, `npm test` y `npm run build`. Si cambias el núcleo, prueba el comportamiento con Vitest. Reproduce la suma y el factorial en el navegador cuando un cambio afecte las trazas o su representación.

`main` contiene las versiones estables. `develop` es la base para nuevas implementaciones. La etiqueta anotada `v0.1.0-mvp` identifica el commit publicado del MVP. Antes de publicar, comprueba las referencias de origin y usa actualizaciones de avance rápido. Conserva las etiquetas publicadas y los cambios remotos. No reescribas el historial ni uses force push.
