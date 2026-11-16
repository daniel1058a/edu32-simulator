# Simulador visual de CPU (arquitectura de acumulador)

Simulador educativo de CPU que se ejecuta en el navegador. Muestra el flujo de datos entre IR, PC, MUX, ALU, ACC, SW y la RAM, con animación por micropasos. Incluye ALU con operaciones y banderas, pila, y panel de procesos con estados y planificación Round-Robin.

## Stack

- **React 18 + TypeScript (strict)**
- **Vite**
- **Tailwind CSS**
- **Vitest**

## Instalación y ejecución

Requisitos: Node.js 18+ y npm.

```bash
# Instalar dependencias
npm install

# Ejecutar en modo desarrollo
npm run dev

# Compilar para producción
npm run build

# Previsualizar la compilación
npm run preview
```

## Verificación

```bash
# Comprobación de tipos
npm run typecheck

# Pruebas
npm test
```

## Uso básico

1. Escribe o carga un programa en ensamblador en el editor.
2. Usa **Ejemplos** para cargar programas precargados.
3. **Cargar** (barra superior) abre un archivo `.asm`; **Guardar** descarga el programa actual.
4. **Ensamblar** traduce y carga el programa en la CPU.
5. Ejecuta con **Ejecutar**, avanza por instrucción o por micro paso desde la barra inferior.
6. Ajusta **Velocidad**, **Binario**, **Animaciones** y abre **Configuraciones** para tamaño de pila (SP inicial) y quantum.

## Ejemplos precargados

- **Capítulo 5:** `suma-simple`, `bucle-contador`, `factorial-5`, `suma-arreglo`
- **ALU:** `alu-desbordamiento`, `alu-acarreo`
- **Procesos:** `proceso-calculo`, `proceso-espera` (útiles para crear procesos en el planificador)

## Resumen del ISA

- **Palabra:** 16 bits. **Instrucción:** 1 palabra. **PC** avanza de 2 en 2 (direcciones pares).
- **RAM:** 128 palabras (direcciones 0 a 254).
- **Registros:** `PC`, `IR`, `ACC`, `SP`, `SW` (banderas `Z, N, C, V`), y registros internos `MAR`/`MDR`.
- **Pila:** crece hacia abajo; `SP` inicial configurable (por defecto 254).
- **Acceso a memoria:** solo mediante `LDA` y `STA` (arquitectura de acumulador).

### Formato de instrucción (16 bits)

```
 15      11 10 9  8 7            0
+----------+--+----+--------------+
|  opcode  |r | md |   operando   |
+----------+--+----+--------------+
```

- `opcode` (5 bits), `r` reservado (0), `md` modo (2 bits), `operando` (8 bits).
- **Modos:** `00` implícito, `01` inmediato (`#n`, 8 bits con signo), `10` directo (dirección/etiqueta), `11` indirecto (`[dir]`).

### Conjunto de instrucciones

| # | Mnemónico | Efecto | Banderas |
|---|-----------|--------|----------|
| 0 | NOP | Sin operación | – |
| 1 | HLT | Detiene el programa / termina el proceso | – |
| 2 | LDA op | `ACC ← op` | Z N |
| 3 | STA op | `mem[op] ← ACC` | – |
| 4 | ADD op | `ACC ← ACC + op` | Z N C V |
| 5 | SUB op | `ACC ← ACC − op` | Z N C V |
| 6 | MUL op | `ACC ← ACC × op` (16 bits bajos) | Z N C V |
| 7 | DIV op | `ACC ← ACC ÷ op` (entero con signo, error si op=0) | Z N |
| 8 | MOD op | `ACC ← ACC mod op` (error si op=0) | Z N |
| 9 | AND op | `ACC ← ACC & op` | Z N |
| 10 | OR op | `ACC ← ACC \| op` | Z N |
| 11 | XOR op | `ACC ← ACC ^ op` | Z N |
| 12 | NOT | `ACC ← ~ACC` | Z N |
| 13 | NEG | `ACC ← −ACC` | Z N C V |
| 14 | SHL op | Desplazamiento lógico a la izquierda | Z N C |
| 15 | SHR op | Desplazamiento lógico a la derecha | Z N C |
| 16 | SAR op | Desplazamiento aritmético a la derecha | Z N C |
| 17 | ROL op | Rotación a la izquierda | Z N C |
| 18 | ROR op | Rotación a la derecha | Z N C |
| 19 | CMP op | Calcula `ACC − op`, descarta resultado | Z N C V |
| 20 | INC | `ACC ← ACC + 1` | Z N V |
| 21 | DEC | `ACC ← ACC − 1` | Z N V |
| 22 | JMP dir | `PC ← dir` | – |
| 23 | JZ dir | Salta si `Z=1` | – |
| 24 | JNZ dir | Salta si `Z=0` | – |
| 25 | JN dir | Salta si `N=1` | – |
| 26 | JC dir | Salta si `C=1` | – |
| 27 | JV dir | Salta si `V=1` | – |
| 28 | CALL dir | `push(PC); PC ← dir` | – |
| 29 | RET | `PC ← pop()` | – |
| 30 | PUSH | `push(ACC)` | – |
| 31 | POP | `ACC ← pop()` | Z N |

**Banderas:** `Z` resultado cero, `N` bit 15, `C` acarreo/préstamo o último bit expulsado en desplazamientos/rotaciones, `V` desbordamiento con signo.

### Ensamblador

- Una instrucción por línea. Comentarios con `;`. Etiquetas `nombre:`. Directiva `.word valor`.
- Operandos: `#5` inmediato, `10` o `etiqueta` directo, `[etiqueta]` indirecto.
- Errores en español con número de línea: `SYNTAX_ERROR`, `UNKNOWN_MNEMONIC`, `UNKNOWN_LABEL`, `DUPLICATE_LABEL`, `OPERAND_OUT_OF_RANGE`, `PROGRAM_TOO_LARGE`.

### Errores de ejecución

`DIV_BY_ZERO`, `INVALID_OPCODE`, `ADDRESS_OUT_OF_RANGE`, `ADDRESS_MISALIGNED`, `STACK_OVERFLOW`, `STACK_UNDERFLOW`.

## Procesos

- Estados: `NUEVO`, `LISTO`, `EJECUTANDO`, `BLOQUEADO`, `TERMINADO`.
- Planificador **Round-Robin** con quantum configurable.
- Cambio de contexto visible (guarda/restaura `PC`, `ACC`, `SW`, `SP`).
- Cada proceso se carga en una partición de RAM (`base`/`límite`).
- Escribir un valor `N` en la dirección mapeada `SLEEP` (252) bloquea el proceso por `N` ticks.

## Capturas

Coloca capturas de pantalla en `docs/capturas/` (por ejemplo: `datapath.png`, `editor-ram.png`, `procesos.png`) y enlázalas aquí si lo deseas. Ejemplo:

- `docs/capturas/datapath.png`: vista del datapath y la RAM durante la ejecución.
- `docs/capturas/procesos.png`: panel de procesos con cola de listos y línea de tiempo.

<!-- TODO(capturas): agregar imágenes reales del simulador en docs/capturas/ -->
