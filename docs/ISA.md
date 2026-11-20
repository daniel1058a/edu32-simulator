# ISA EDU-32 — Especificación (MVP)

Documento normativo. Si algo aquí contradice al código, el código está mal.

El simulador implementa las instrucciones enteras y pseudoinstrucciones de esta especificación. El ensamblador y la tabla de opcodes están en `src/core/edu32/`. El ciclo por reloj y las trazas se describen en [Microarquitectura](MICROARCHITECTURE.md).

## 1. Resumen

| Aspecto | Valor |
|---|---|
| Palabra | 32 bits, complemento a dos |
| Instrucción | 32 bits fijos, formatos R / I / J |
| Estilo | Load/store: solo `LW`, `SW`, `PUSH`, `POP`, `CALL`, `RET` tocan memoria |
| Memoria | 64 KB (`0x0000-0xFFFF`), unificada, byte-addressable, little-endian |
| Alineación | Todo acceso es de palabra y debe estar alineado a 4 |
| Registros | R0-R15 (R0 = 0 siempre, escribirlo se ignora), PC, SP, IR, FLAGS |
| Flags | Z (cero), N (negativo), C (acarreo), V (desbordamiento) |
| Reservado (fuera del MVP) | F0-F7 y opcodes `0x30-0x37` (FPU IEEE 754) |

Estado inicial tras reset: todos los R = 0, PC = `0x0000`, SP = `0x10000`, FLAGS = 0, memoria limpia salvo el programa cargado.

**Convención de registros:** R1 = retorno; R1-R3 = argumentos; R4-R13 = temporales; R14 = FP opcional; R15 = libre.

## 2. Mapa de memoria

| Zona | Rango | Uso |
|---|---|---|
| Código | `0x0000-0x3FFF` | Instrucciones (máx. 4096) |
| Datos | `0x4000-0x7FFF` | `.data` se carga desde `0x4000` |
| Pila | `0x8000-0xFFFF` | Crece hacia abajo; SP inicial `0x10000` |

- `PUSH`: `SP ← SP−4`, luego `Mem[SP] ← valor`. El primer push escribe en `0xFFFC`.
- `POP`: `valor ← Mem[SP]`, luego `SP ← SP+4`.
- Si `SP−4 < 0x8000` → excepción `STACK_OVERFLOW`. Si `SP ≥ 0x10000` al hacer POP/RET → `STACK_UNDERFLOW`.
- Se permite escribir en cualquier zona (von Neumann); el acceso fuera de `0x0000-0xFFFF` es excepción.

## 3. Formatos

```
Bit:   31      26 25   22 21   18 17   14 13            0
R:    | opcode(6)| rd(4) | rs1(4)| rs2(4)|   cero (14)    |
I:    | opcode(6)| rd(4) | rs1(4)|       imm18 (18)       |
J:    | opcode(6)|            offset26 (26)               |
```

- Campos de registro no usados por una instrucción se codifican en 0.
- `imm18` con signo (−131072..131071), **excepto** `ANDI`, `ORI`, `LUI` (sin signo, 0..262143).
- `SHLI`/`SHRI`: imm 0..31.
- **J:** `offset26` con signo, en **palabras**. `destino = PC_siguiente + offset×4`, con `PC_siguiente = dirección_de_la_instrucción + 4`.
- `NOP`, `HALT` y `RET` usan formato J con offset 0.

## 4. Tabla de opcodes (MVP)

Columna *Flags*: qué flags se actualizan. "—" = no toca flags.

| Op | Mnemónico | Fmt | Operandos | Semántica | Flags |
|---|---|---|---|---|---|
| `00` | NOP | J | — | nada | — |
| `01` | HALT | J | — | detiene la CPU | — |
| `02` | ADD | R | rd,rs1,rs2 | rd ← rs1 + rs2 | ZNCV |
| `03` | SUB | R | rd,rs1,rs2 | rd ← rs1 − rs2 | ZNCV |
| `04` | MUL | R | rd,rs1,rs2 | rd ← 32 bits bajos de rs1·rs2 | ZN |
| `05` | DIV | R | rd,rs1,rs2 | rd ← rs1 / rs2 (con signo, trunca a 0); rs2=0 → `DIV_BY_ZERO` | — |
| `06` | MOD | R | rd,rs1,rs2 | rd ← rs1 % rs2 (signo del dividendo); rs2=0 → `DIV_BY_ZERO` | — |
| `07` | AND | R | rd,rs1,rs2 | and bit a bit | ZN |
| `08` | OR | R | rd,rs1,rs2 | or bit a bit | ZN |
| `09` | XOR | R | rd,rs1,rs2 | xor bit a bit | ZN |
| `0A` | NOT | R | rd,rs1 | rd ← ~rs1 | ZN |
| `0B` | SHL | R | rd,rs1,rs2 | desplazamiento lógico izq. por (rs2 & 31) | ZN |
| `0C` | SHR | R | rd,rs1,rs2 | desplazamiento lógico der. | ZN |
| `0D` | SAR | R | rd,rs1,rs2 | desplazamiento aritmético der. | ZN |
| `0E` | CMP | R | rs1,rs2 | calcula rs1 − rs2, descarta resultado | ZNCV |
| `0F` | MOV | R | rd,rs1 | rd ← rs1 | — |
| `10` | ADDI | I | rd,rs1,imm | rd ← rs1 + imm (signo) | ZNCV |
| `11` | ANDI | I | rd,rs1,imm | rd ← rs1 & imm (sin signo) | ZN |
| `12` | ORI | I | rd,rs1,imm | rd ← rs1 \| imm (sin signo) | ZN |
| `13` | SHLI | I | rd,rs1,imm | desplazamiento por constante | ZN |
| `14` | SHRI | I | rd,rs1,imm | desplazamiento por constante | ZN |
| `15` | CMPI | I | rs1,imm | rs1 − imm, solo flags (rd=0) | ZNCV |
| `16` | LUI | I | rd,imm | rd ← imm18 << 14 | — |
| `18` | LW | I | rd,[rs1+imm] | rd ← Mem32[rs1+imm] | — |
| `19` | SW | I | rd,[rs1+imm] | Mem32[rs1+imm] ← rd | — |
| `1C` | PUSH | R | rd | SP ← SP−4; Mem[SP] ← rd | — |
| `1D` | POP | R | rd | rd ← Mem[SP]; SP ← SP+4 | — |
| `20` | JMP | J | label | PC ← destino | — |
| `21` | CALL | J | label | push(PC_siguiente); PC ← destino | — |
| `22` | RET | J | — | PC ← pop() | — |
| `23` | BEQ | J | label | salta si Z=1 | — |
| `24` | BNE | J | label | salta si Z=0 | — |
| `25` | BLT | J | label | salta si N≠V | — |
| `26` | BGE | J | label | salta si N=V | — |
| `27` | BGT | J | label | salta si Z=0 y N=V | — |
| `28` | BLE | J | label | salta si Z=1 o N≠V | — |

Opcodes `17`, `1E-1F`, `29-2F` y `38-3F` no están asignados → `INVALID_OPCODE`. `30-37` reservados para la FPU.

### Semántica de flags

- **Suma:** C = acarreo de salida del bit 31. V = overflow con signo.
- **Resta / CMP / CMPI:** C = 1 si **no** hubo préstamo (es decir, `a ≥ b` sin signo). V = overflow con signo.
- **Lógicas, MUL, shifts:** Z y N según el resultado; C y V **no se modifican**.
- **MOV, LUI, LW, SW, PUSH, POP, saltos, DIV, MOD:** no tocan flags.
- Z = resultado == 0. N = bit 31 del resultado.

## 5. Pseudoinstrucciones (las expande el ensamblador)

| Pseudo | Expansión |
|---|---|
| `LI rd, v` (v cabe en imm18 con signo) | `ADDI rd, R0, v` (1 instrucción) |
| `LI rd, v` (no cabe, o es una etiqueta de datos) | `LUI rd, (v>>>14)` + `ORI rd, rd, (v & 0x3FFF)` (2 instrucciones) |
| `INC rd` / `DEC rd` | `ADDI rd, rd, 1` / `ADDI rd, rd, -1` |
| `CLR rd` | `MOV rd, R0` |

Regla: si `LI` recibe una **etiqueta**, siempre se expande a 2 instrucciones (así el tamaño no depende de la dirección final y se evitan problemas de dos pasadas).

## 6. Sintaxis del ensamblador

```asm
.data
arr:    .word 3, 7, 1, 9      ; enteros de 32 bits
buf:    .space 16             ; bytes reservados (múltiplo de 4)

.text
main:   LI   R1, arr
        LW   R2, [R1 + 4]     ; R2 = 7
        HALT                  ; ';' inicia un comentario
```

- Etiquetas: `nombre:` (letras, dígitos, `_`; no empiezan por dígito). Pueden ir solas en una línea.
- Registros `R0-R15` insensibles a mayúsculas; `SP` y `PC` no son operandos válidos en el MVP.
- Inmediatos: decimal (`-5`), hex (`0x1F`), binario (`0b101`).
- Directivas: `.text`, `.data`, `.word`, `.space`. `.data` se ubica desde `0x4000`.
- Dirección de memoria: `[rs1]`, `[rs1 + imm]`, `[rs1 - imm]`.
- Dos pasadas: (1) calcular direcciones de etiquetas, (2) codificar.
- Errores con número de línea y mensaje claro, y **sin lanzar excepciones no controladas**.

### Errores del ensamblador (códigos)

`SYNTAX_ERROR`, `UNKNOWN_MNEMONIC`, `INVALID_REGISTER`, `UNDEFINED_LABEL`, `DUPLICATE_LABEL`, `IMM_OUT_OF_RANGE`, `WRONG_OPERAND_COUNT`, `PROGRAM_TOO_LARGE`.

## 7. Excepciones de la CPU

`DIV_BY_ZERO`, `INVALID_OPCODE`, `MISALIGNED_ACCESS`, `MEM_OUT_OF_RANGE`, `STACK_OVERFLOW`, `STACK_UNDERFLOW`, `MAX_STEPS_EXCEEDED` (límite configurable contra bucles infinitos, por defecto 100000). Al producirse, la CPU pasa a estado `FAULT` con el código y el PC de la instrucción culpable.

## 8. Ciclo de instrucción (4 fases)

| Fase | Microoperaciones |
|---|---|
| **FETCH** | `MAR ← PC`; `MDR ← Mem[MAR]`; `IR ← MDR`; `PC ← PC + 4` |
| **DECODE** | separar campos, leer `rs1`/`rs2`/`rd`, extender signo del inmediato, generar señales de control |
| **EXECUTE** | ALU opera / calcula dirección efectiva / evalúa condición del salto; `LW`, `SW`, `PUSH`, `POP`, `CALL`, `RET` acceden a memoria aquí |
| **WRITEBACK** | escribir registro destino, flags y/o PC |

## 9. Señales de control por clase de instrucción

`RegWrite`, `ALUSrc` (0 = registro, 1 = inmediato), `ALUOp`, `MemRead`, `MemWrite`, `MemToReg`, `Branch`, `Jump`, `FlagsWrite`.

| Clase | RegWrite | ALUSrc | ALUOp | MemRead | MemWrite | MemToReg | Branch | Jump | FlagsWrite |
|---|---|---|---|---|---|---|---|---|---|
| ADD/SUB (R) | 1 | 0 | ADD/SUB | 0 | 0 | 0 | 0 | 0 | 1 |
| MUL/lógicas/shifts (R) | 1 | 0 | op | 0 | 0 | 0 | 0 | 0 | 1 |
| DIV/MOD/MOV | 1 | 0 | op | 0 | 0 | 0 | 0 | 0 | 0 |
| CMP | 0 | 0 | SUB | 0 | 0 | 0 | 0 | 0 | 1 |
| ADDI/ANDI/ORI/SHLI/SHRI | 1 | 1 | op | 0 | 0 | 0 | 0 | 0 | 1 |
| CMPI | 0 | 1 | SUB | 0 | 0 | 0 | 0 | 0 | 1 |
| LUI | 1 | 1 | LUI | 0 | 0 | 0 | 0 | 0 | 0 |
| LW | 1 | 1 | ADD | 1 | 0 | 1 | 0 | 0 | 0 |
| SW | 0 | 1 | ADD | 0 | 1 | 0 | 0 | 0 | 0 |
| PUSH | 0 | 0 | — | 0 | 1 | 0 | 0 | 0 | 0 |
| POP | 1 | 0 | — | 1 | 0 | 1 | 0 | 0 | 0 |
| JMP / CALL / RET | 0 | 0 | — | (CALL: 0/1; RET: 1/0) | | 0 | 0 | 1 | 0 |
| BEQ…BLE | 0 | 0 | — | 0 | 0 | 0 | 1 | 0 | 0 |
| NOP / HALT | 0 | 0 | — | 0 | 0 | 0 | 0 | 0 | 0 |

Para CALL: `MemWrite=1`. Para RET: `MemRead=1`.

## 10. Vectores de prueba (codificación)

Estos valores son contractuales; los tests del ensamblador deben coincidir.

| Instrucción | Hex |
|---|---|
| `NOP` | `0x00000000` |
| `HALT` | `0x04000000` |
| `ADD R1,R2,R3` | `0x0848C000` |
| `MUL R2,R2,R1` | `0x10884000` |
| `CMP R1,R2` | `0x38048000` |
| `ADDI R1,R0,5` | `0x40400005` |
| `ADDI R1,R1,-1` | `0x4047FFFF` |
| `LI R2,1` | `0x40800001` |
| `CMPI R1,1` | `0x54040001` |
| `LUI R1,1` | `0x58400001` |
| `LW R2,[R1+4]` | `0x60840004` |
| `PUSH R3` | `0x70C00000` |
| `JMP` offset −4 | `0x83FFFFFC` |
| `RET` | `0x88000000` |
| `BEQ` offset −2 | `0x8FFFFFFE` |

## 11. Programa de referencia: factorial de 5

```asm
.text
        LI    R1, 5         ; n
        LI    R2, 1         ; acumulador
loop:   CMPI  R1, 1
        BLE   fin
        MUL   R2, R2, R1
        ADDI  R1, R1, -1
        JMP   loop
fin:    HALT                ; resultado: R2 = 120
```

Ensamblado esperado:

| Dir | Hex | Instrucción |
|---|---|---|
| `0x00` | `0x40400005` | `ADDI R1,R0,5` |
| `0x04` | `0x40800001` | `ADDI R2,R0,1` |
| `0x08` | `0x54040001` | `CMPI R1,1` |
| `0x0C` | `0xA0000003` | `BLE fin` (offset +3) |
| `0x10` | `0x10884000` | `MUL R2,R2,R1` |
| `0x14` | `0x4047FFFF` | `ADDI R1,R1,-1` |
| `0x18` | `0x83FFFFFB` | `JMP loop` (offset −5) |
| `0x1C` | `0x04000000` | `HALT` |

## 12. Fuera de alcance del MVP

FPU (F0-F7, opcodes `30-37`), pipeline, caché, múltiples núcleos, interrupciones, `LB/SB`, comparaciones sin signo, E/S, caracteres.
