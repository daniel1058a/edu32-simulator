# EDU-32 — Simulador de CPU educativo

Fundación de un simulador web educativo para la CPU **EDU-32**: ISA de 32 bits,
ensamblador de dos pasadas y tests contractuales.

> Estado actual: ISA y ensamblador completos. La CPU y los paneles interactivos
> se implementarán en la siguiente etapa.

## Características

- ISA EDU-32 con formatos **R / I / J**, 16 registros, 64 KB de memoria
  little-endian y pila descendente.
- Tabla de instrucciones tipada como única fuente de verdad en
  `src/core/isa.ts`.
- Ensamblador con `.text`, `.data`, `.word`, `.space`, etiquetas, comentarios,
  inmediatos decimal/hex/binario, direccionamiento `[rs1 + imm]` y
  pseudoinstrucciones `LI`, `INC`, `DEC`, `CLR`.
- Errores del ensamblador con línea y código, sin lanzar excepciones.
- UI placeholder con React 18 + Tailwind; todavía sin lógica de CPU.

## Requisitos

- Node.js 20.19 o superior.
- npm 10 o superior.

## Comandos

```bash
npm install
npm test          # tests de ISA y ensamblador
npm run build     # verificación TypeScript + build de producción
npm run dev       # servidor de desarrollo
```

## Estructura

```text
docs/ISA.md                 Especificación normativa de la ISA
src/core/isa.ts             Tabla de instrucciones + encode/decode
src/core/assembler.ts       Ensamblador de dos pasadas
src/core/__tests__/         Tests de ISA y ensamblador
src/App.tsx                 Placeholder visual
AGENTS.md                   Reglas de arquitectura y comandos
```

## Documentación

La especificación completa de la ISA, opcodes, semántica, vectores de prueba y
programa de referencia está en [`docs/ISA.md`](docs/ISA.md).
