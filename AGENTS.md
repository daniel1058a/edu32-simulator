# AGENTS.md — Simulador EDU-32

Simulador web educativo de la CPU EDU-32. Esta etapa construye únicamente la
**fundación**: ISA, ensamblador y tests. La CPU (`cpu.ts`) y los paneles de UI
llegan en etapas posteriores.

## Stack

- React 18 + TypeScript
- Vite 8
- Tailwind CSS 3
- Vitest 5
- Node.js 20.19+ (probado con Node 26)

## Comandos

```bash
npm install       # instalar dependencias
npm test          # ejecutar todos los tests (Vitest, una pasada)
npm run test:watch
npm run build     # tsc --noEmit && vite build
npm run dev       # servidor de desarrollo
```

**Antes de dar por terminado cualquier cambio:** `npm test` y `npm run build`
deben pasar sin errores.

## Reglas de arquitectura (obligatorias)

1. `src/core/` es TypeScript puro: **prohibido importar React o usar APIs del
   DOM**. No hay `window`, `document`, `localStorage`, etc. en core.
2. La tabla de instrucciones vive **solo** en `src/core/isa.ts`. El ensamblador,
   la CPU y la UI leen opcodes, formatos, operandos, signos y flags de ahí.
   **Nunca duplicar opcodes** ni escribir máscaras de instrucción fuera de
   `isa.ts`.
3. La UI solo renderiza datos ya calculados (p. ej. `StepTrace`); no calcula
   lógica de CPU ni decodifica instrucciones por su cuenta.
4. Todo cambio en `src/core/` requiere un test en `src/core/__tests__/`.
5. Los tests de codificación de `docs/ISA.md` §10 y el factorial de §11 son
   contractuales: no cambiar sus valores esperados.

## Estructura

```text
docs/ISA.md                    Especificación normativa completa
src/core/isa.ts                Única fuente de verdad de la ISA + encode/decode
src/core/assembler.ts          Ensamblador de dos pasadas
src/core/__tests__/isa.test.ts
src/core/__tests__/assembler.test.ts
src/App.tsx                    Placeholder visual (sin lógica de CPU)
src/main.tsx
```

`docs/ISA.md` es normativo. Si el código contradice al documento, el código está
mal. Si el documento es ambiguo, preguntar antes de inventar.

## ISA EDU-32 (resumen)

La especificación completa y la tabla de opcodes están en **`docs/ISA.md`**.
Este resumen es solo un índice rápido.

### Máquina

- Palabra e instrucción: 32 bits fijos, complemento a dos.
- Estilo load/store. Solo `LW`, `SW`, `PUSH`, `POP`, `CALL`, `RET` acceden a
  memoria.
- Memoria unificada de 64 KiB, byte-addressable, little-endian, accesos de
  palabra alineados a 4.
- Registros `R0-R15` (R0 = 0; escribir R0 se ignora), `PC`, `SP`, `IR`,
  `FLAGS` (`Z`, `N`, `C`, `V`).
- Reset: todos los registros a 0, `PC = 0x0000`, `SP = 0x10000`, `FLAGS = 0`.
- Convención: R1 retorno; R1-R3 argumentos; R4-R13 temporales; R14 FP
  opcional; R15 libre.

### Mapa de memoria

| Zona | Rango | Uso |
|---|---|---|
| Código | `0x0000-0x3FFF` | Máximo 4096 instrucciones |
| Datos | `0x4000-0x7FFF` | `.data` se carga desde `0x4000` |
| Pila | `0x8000-0xFFFF` | Crece hacia abajo; SP inicial `0x10000` |

Constantes en `src/core/isa.ts`:

- `MEM_SIZE = 0x10000`
- `CODE_START = 0x0000`, `DATA_START = 0x4000`
- `STACK_BASE = 0x10000` (SP inicial / tope de pila)
- `STACK_LIMIT = 0x8000` (dirección mínima válida de la pila)
- `MAX_CODE_WORDS = 4096`, `MAX_DATA_BYTES = 0x4000`

### Formatos

```text
Bits:  31      26 25   22 21   18 17   14 13            0
R:    | opcode(6)| rd(4) | rs1(4)| rs2(4)|   ceros(14)   |
I:    | opcode(6)| rd(4) | rs1(4)|       imm18(18)       |
J:    | opcode(6)|            offset26(26)                |
```

- Campos de registro no usados se codifican en 0.
- `imm18` con signo (`-131072..131071`) salvo `ANDI`, `ORI`, `LUI`, que son sin
  signo (`0..262143`); `SHLI`/`SHRI` usan `0..31`.
- `offset26` con signo, en palabras. `destino = PC_siguiente + offset × 4`,
  con `PC_siguiente = dirección + 4`.
- `NOP`, `HALT` y `RET` usan formato J con offset 0.

### Clases de instrucciones

- Aritmética: `ADD SUB MUL DIV MOD`
- Lógica: `AND OR XOR NOT`
- Desplazamientos: `SHL SHR SAR SHLI SHRI`
- Comparación: `CMP CMPI` (solo flags)
- Transferencia: `MOV LUI`
- Inmediatos: `ADDI ANDI ORI`
- Memoria: `LW SW`
- Pila: `PUSH POP`
- Control: `JMP CALL RET BEQ BNE BLT BGE BGT BLE`
- Sistema: `NOP HALT`

Flags: suma/resta/CMP/CMPI actualizan `ZNCV`; lógicas, `MUL` y shifts actualizan
`ZN`; `DIV`, `MOD`, `MOV`, `LUI`, memoria, pila y saltos no tocan flags.

### Pseudoinstrucciones

| Pseudo | Expansión |
|---|---|
| `LI rd, v` que cabe en imm18 con signo | `ADDI rd, R0, v` (1 palabra) |
| `LI rd, v` grande o etiqueta | `LUI rd, (v>>>14)` + `ORI rd, rd, (v & 0x3FFF)` (2 palabras) |
| `INC rd` | `ADDI rd, rd, 1` |
| `DEC rd` | `ADDI rd, rd, -1` |
| `CLR rd` | `MOV rd, R0` |

**Regla contractual:** `LI` con etiqueta siempre ocupa 2 palabras, aunque la
dirección quepa en imm18.

### Sintaxis del ensamblador

- Secciones `.text` y `.data` (`.text` es la sección inicial).
- `.word v1, v2, ...` (enteros de 32 bits) y `.space n` (múltiplo de 4 bytes)
  dentro de `.data`.
- Etiquetas `nombre:` con letras, dígitos y `_`, sin empezar por dígito.
  Pueden ir solas o al inicio de una instrucción.
- Comentarios con `;` hasta el final de la línea.
- Inmediatos decimales, `0x` hexadecimales y `0b` binarios, con signo opcional.
- Direccionamiento `[rs1]`, `[rs1 + imm]`, `[rs1 - imm]`.
- Registros y mnemónicos insensibles a mayúsculas. Etiquetas sensibles a
  mayúsculas.

### Errores del ensamblador

Códigos: `SYNTAX_ERROR`, `UNKNOWN_MNEMONIC`, `INVALID_REGISTER`,
`UNDEFINED_LABEL`, `DUPLICATE_LABEL`, `IMM_OUT_OF_RANGE`,
`WRONG_OPERAND_COUNT`, `PROGRAM_TOO_LARGE`.

`assemble()` **nunca lanza**. Devuelve:

```ts
{ ok: true, program: { words, dataBytes, labels, instructions } }
// o
{ ok: false, errors: Array<{ line, code, message }> }
```

`program.instructions` contiene una entrada `{ address, word, line, source,
mnemonic }` por cada palabra emitida (las pseudoinstrucciones expandidas
aparecen como instrucciones reales). Es lo que la UI usará para mostrar código
máquina. `words` es `Uint32Array`, `dataBytes` es `Uint8Array`.

## Decisiones tomadas en esta fundación

- `STACK_BASE` es el tope/SP inicial (`0x10000`); `STACK_LIMIT` es el límite
  inferior (`0x8000`). Si en el futuro se prefiere la convención inversa, se
  debe cambiar en un solo lugar (`isa.ts`) y actualizar los tests.
- Los saltos (`JMP`, `CALL`, condicionales) aceptan etiquetas y, además, un
  offset numérico en palabras. Esto permite ensamblar literalmente los vectores
  de `docs/ISA.md` §10 (`JMP -4`, `BEQ -2`). La forma normal de uso es con
  etiquetas.
- `.word` y `.space` solo son válidas dentro de `.data`; usarlas en `.text`
  produce `SYNTAX_ERROR`.
- `.word` acepta el rango `-2^31..2^32-1` y serializa en complemento a dos
  little-endian.
- Un programa puede ocupar exactamente 4096 instrucciones y 16384 bytes de
  datos; superar esos límites produce `PROGRAM_TOO_LARGE`.
- `R0` se acepta como operando (la CPU futura ignorará las escrituras). `SP` y
  `PC` no son operandos válidos y producen `INVALID_REGISTER`.
- Los tests cubren los 15 vectores de §10, las 8 palabras del factorial de §11,
  la expansión de `LI` de 32 bits, etiquetas de `.data` desde `0x4000` y todos
  los códigos de error de §6.

## Próximos pasos (fuera de esta sesión)

- `src/core/cpu.ts`: ciclo FETCH/DECODE/EXECUTE/WRITEBACK, flags, pila y
  excepciones. Debe usar `decode()` de `isa.ts`, no duplicar campos.
- `StepTrace` y paneles de UI. La UI no debe reimplementar decodificación.
- Tests de CPU para instrucciones, flags, memoria, pila y excepciones.
