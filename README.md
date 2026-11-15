# EDU-32 — Simulador de CPU educativo

Fundación de un simulador web educativo para la CPU **EDU-32**: ISA de 32 bits,
ensamblador de dos pasadas y núcleo de CPU con trazas por fase.

> Estado actual: ISA, ensamblador y núcleo de CPU completos, con 107 tests.
> Los paneles interactivos de la UI se implementarán en la siguiente etapa.

## Características

- ISA EDU-32 con formatos **R / I / J**, 16 registros, 64 KB de memoria
  little-endian y pila descendente.
- Tabla de instrucciones tipada como única fuente de verdad en
  `src/core/isa.ts`, incluida la tabla de señales de control de §9.
- Ensamblador con `.text`, `.data`, `.word`, `.space`, etiquetas, comentarios,
  inmediatos decimal/hex/binario, direccionamiento `[rs1 + imm]` y
  pseudoinstrucciones `LI`, `INC`, `DEC`, `CLR`.
- Errores del ensamblador con línea y código, sin lanzar excepciones.
- CPU con ciclo FETCH / DECODE / EXECUTE / WRITEBACK, flags, pila, excepciones
  (`FAULT`) y trazas didácticas (`StepTrace`).
- Ejecución por fases (`step`), por instrucción (`stepInstruction`) o hasta
  `HALT`/`FAULT` (`run`).
- UI placeholder con React 18 + Tailwind; pendiente de paneles interactivos.

## Requisitos

- Node.js 20.19 o superior.
- npm 10 o superior.

## Comandos

```bash
npm install
npm test          # tests de ISA, ensamblador y CPU
npm run build     # verificación TypeScript + build de producción
npm run dev       # servidor de desarrollo
```

## Estructura

```text
docs/ISA.md                    Especificación normativa de la ISA
src/core/isa.ts                Tabla de instrucciones + encode/decode + señales
src/core/assembler.ts          Ensamblador de dos pasadas
src/core/cpu.ts                Núcleo de CPU por fases + StepTrace
src/core/__tests__/isa.test.ts
src/core/__tests__/assembler.test.ts
src/core/__tests__/cpu.test.ts
src/App.tsx                    Placeholder visual
AGENTS.md                      Reglas de arquitectura y comandos
```

## Documentación

La especificación completa de la ISA, opcodes, semántica, vectores de prueba y
programa de referencia está en [`docs/ISA.md`](docs/ISA.md).
