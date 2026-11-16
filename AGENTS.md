# AGENTS.md — Simulador visual de CPU (estilo RISC sobre acumulador)

Léelo completo antes de tocar código. Estas reglas valen para todas las sesiones.

## 1. Qué es el proyecto
Simulador educativo de CPU que se ejecuta en el navegador. Muestra el flujo de bits entre IR, PC, MUX, ALU, ACC, SW y la RAM, con micropasos animados. Añade una ALU con más operaciones y banderas, una pila, y un panel de procesos con estados.

Stack fijo: **React 18 + TypeScript (strict) + Vite + Tailwind CSS + Vitest**. No añadas otras dependencias sin pedirlo.

## 2. Reglas inquebrantables
1. **`src/components/datapath/` está CONGELADO.** No lo edites, no lo renombres, no lo reformatees. Solo recibe props (`DatapathState`, ver §5) y dibuja. Si crees que necesita un cambio, detente y pregunta.
2. El núcleo (`src/core/`) es TypeScript puro: **sin React, sin DOM, sin `Date`/`Math.random`**. Debe ser determinista y testeable.
3. La UI nunca calcula nada de la CPU. Solo muestra lo que emite `src/core/`.
4. Cada cambio en `src/core/` va con pruebas Vitest. Antes de dar una tarea por terminada ejecuta `npm run typecheck && npm test` y pega el resultado.
5. Una fase por sesión. No adelantes fases ni refactorices código que no se te pidió tocar.
6. Si algo no está especificado, **pregunta o deja un `TODO(pregunta)`**. No inventes.
7. Mensajes de error y textos de interfaz en español.

## 3. Arquitectura (acumulador, estilo RISC)
Es un diseño de **acumulador con instrucciones de longitud fija (16 bits) y acceso a memoria solo por LDA/STA**. No hay banco de registros: no lo agregues, porque cambiaría el flujo de bits visual.

- Palabra: 16 bits. Instrucción: 1 palabra. PC avanza +2 (direcciones en bytes, siempre pares).
- RAM: 128 palabras (direcciones 0 a 254). Configurable en una constante.
- Registros: `PC`, `IR`, `ACC`, `SP`, `SW`, más internos `MAR`/`MDR` (solo para animar).
- `SW` (palabra de estado): bits **Z, N, C, V** (el dibujo tiene campos extra para C y V).
- La pila crece hacia abajo; `SP` empieza en la última dirección par de la RAM de datos (valor configurable).

### Formato de instrucción (16 bits)
```
 15      11 10 9  8 7            0
+----------+--+----+--------------+
|  opcode  |r | md |   operando   |
+----------+--+----+--------------+
```
- `opcode` (5 bits), `r` reservado (0), `md` modo (2 bits), `operando` (8 bits).
- Modos: `00` implícito, `01` inmediato (con signo, 8 bits), `10` directo (dirección), `11` indirecto (la dirección está en memoria).

### Conjunto de instrucciones (32 opcodes)
| # | Mnemónico | Efecto | Banderas |
|---|-----------|--------|----------|
| 0 | NOP | nada | – |
| 1 | HLT | detiene el programa / termina el proceso | – |
| 2 | LDA op | ACC ← op | Z N |
| 3 | STA op | mem[op] ← ACC | – |
| 4 | ADD op | ACC ← ACC + op | Z N C V |
| 5 | SUB op | ACC ← ACC − op | Z N C V |
| 6 | MUL op | ACC ← ACC × op (16 bits bajos) | Z N C V |
| 7 | DIV op | ACC ← ACC ÷ op (entero con signo). Op = 0 → error | Z N |
| 8 | MOD op | ACC ← ACC mod op. Op = 0 → error | Z N |
| 9 | AND op | ACC ← ACC & op | Z N |
| 10 | OR op | ACC ← ACC \| op | Z N |
| 11 | XOR op | ACC ← ACC ^ op | Z N |
| 12 | NOT | ACC ← ~ACC | Z N |
| 13 | NEG | ACC ← −ACC | Z N C V |
| 14 | SHL op | desplaza lógico a la izquierda op bits | Z N C |
| 15 | SHR op | desplaza lógico a la derecha | Z N C |
| 16 | SAR op | desplaza aritmético a la derecha | Z N C |
| 17 | ROL op | rota a la izquierda | Z N C |
| 18 | ROR op | rota a la derecha | Z N C |
| 19 | CMP op | calcula ACC − op, descarta resultado | Z N C V |
| 20 | INC | ACC ← ACC + 1 | Z N V |
| 21 | DEC | ACC ← ACC − 1 | Z N V |
| 22 | JMP dir | PC ← dir | – |
| 23 | JZ dir | salta si Z=1 | – |
| 24 | JNZ dir | salta si Z=0 | – |
| 25 | JN dir | salta si N=1 | – |
| 26 | JC dir | salta si C=1 | – |
| 27 | JV dir | salta si V=1 | – |
| 28 | CALL dir | push(PC); PC ← dir | – |
| 29 | RET | PC ← pop() | – |
| 30 | PUSH | push(ACC) | – |
| 31 | POP | ACC ← pop() | Z N |

Definición de banderas (aritmética de 16 bits en complemento a dos):
- `Z` = resultado 0. `N` = bit 15 del resultado.
- `C` en suma = acarreo de salida; en resta = **préstamo** (C=1 si ACC < op sin signo).
- `V` = desbordamiento con signo.
- Desplazamientos y rotaciones: `C` = último bit expulsado.

### Errores de ejecución (el motor lanza `CpuFault`, no excepciones sueltas)
`DIV_BY_ZERO`, `INVALID_OPCODE`, `ADDRESS_OUT_OF_RANGE`, `ADDRESS_MISALIGNED`, `STACK_OVERFLOW`, `STACK_UNDERFLOW`.

### Ensamblador
- Una instrucción por línea. Comentarios con `;`. Etiquetas `nombre:`. Directiva `.word valor` para datos.
- Operandos: `#5` inmediato, `10` o `etiqueta` directo, `[etiqueta]` indirecto.
- Errores con número de línea y mensaje en español: `SYNTAX_ERROR`, `UNKNOWN_MNEMONIC`, `UNKNOWN_LABEL`, `DUPLICATE_LABEL`, `OPERAND_OUT_OF_RANGE`, `PROGRAM_TOO_LARGE`.

## 4. Ciclo de instrucción y micropasos
Cada instrucción se divide en micropasos. Cada micropaso lo emite el núcleo como un evento que la UI anima:

| Fase | Micropaso | Qué se activa |
|------|-----------|---------------|
| FETCH | F1 | PC → MUX → bus de direcciones |
| FETCH | F2 | RAM → bus de datos → IR; PC ← PC + 2 |
| DECODE | D1 | IR → Unidad de control (señales de control) |
| EXECUTE | E1 | si hay operando en memoria: dirección por MUX, lectura RAM → bus de datos → ALU |
| EXECUTE | E2 | la ALU opera y actualiza `SW` |
| WRITEBACK | W1 | resultado → ACC, o ACC → RAM (STA/PUSH/CALL) |

Los saltos y `NOP` omiten los micropasos que no aplican.

## 5. Contrato de la UI congelada
`src/components/datapath/CpuDatapath.tsx` recibe SOLO esto (en `src/types/datapath.ts`):
```ts
export interface DatapathState {
  pc: number; ir: string;            // ir = texto simbólico, p. ej. "ADD #5"
  acc: number; sw: { z: 0|1; n: 0|1; c: 0|1; v: 0|1 };
  aluA: number; aluB: number; aluOp: string;
  controlSignals: string[];          // p. ej. ["MEM_READ","ALU_ADD","ACC_LOAD"]
  activeWires: WireId[];             // qué cables resaltar en este micropaso
  activeBuses: ('data'|'address'|'control')[];
  binaryMode: boolean; animations: boolean;
}
```
La función `microStepToDatapath(step: MicroStepEvent): DatapathState` vive fuera de la carpeta congelada (`src/adapters/`).

## 6. Apariencia (tomada de la referencia; verificar colores con cuentagotas)
- Fondo de la página gris medio; panel de CPU gris claro con esquinas redondeadas; título «CPU» y «RAM» en negrita.
- Cables de datos internos: **cian**. Cables de direcciones: **amarillo**. Señales de control: **rosa**.
- Buses hacia la RAM: DATA BUS **azul**, ADDRESS BUS **naranja**, CONTROL BUS **rojo**, con su etiqueta del mismo color.
- RAM: columna de direcciones en naranja, instrucciones en columna gris, botón «VACIAR» debajo.
- Barra inferior: «Programa», «Instrucción», «Micro paso» (reiniciar, ejecutar, siguiente), deslizador «Velocidad»; casillas «Binario» y «Animaciones».
- Barra superior: Manual, Ejemplos, Cargar, Guardar, Configuraciones.

## 7. Procesos (fase 5)
- `PCB`: `pid`, `nombre`, `estado`, `pc`, `acc`, `sw`, `sp`, `base`, `limite`, `quantumRestante`, `motivoEspera`, métricas de tiempo.
- Estados: `NUEVO`, `LISTO`, `EJECUTANDO`, `BLOQUEADO`, `TERMINADO`. Solo se permiten estas transiciones: NUEVO→LISTO, LISTO→EJECUTANDO, EJECUTANDO→LISTO (quantum agotado), EJECUTANDO→BLOQUEADO, BLOQUEADO→LISTO, EJECUTANDO→TERMINADO (`HLT` o fallo).
- Planificador Round-Robin con quantum configurable. FIFO después, si hay tiempo.
- Cambio de contexto: guarda y restaura `pc`, `acc`, `sw`, `sp`. Es visible en la UI.
- Cada proceso tiene su partición de RAM (`base`/`limite`); salirse de ella = fallo y el proceso pasa a TERMINADO.
- Bloqueo: escribir un valor N en la dirección mapeada `SLEEP` (constante) bloquea el proceso N ticks.

## 8. Estructura de carpetas
```
src/
  core/        assembler.ts  cpu.ts  alu.ts  memory.ts  isa.ts  process.ts  scheduler.ts
  adapters/    microStepToDatapath.ts
  state/       CPUContext.tsx
  components/
    datapath/  (CONGELADO)
    ram/  controls/  editor/  stack/  processes/  alu-panel/
  types/
  examples/    programas de ejemplo .asm
tests/         *.test.ts
```

## 9. Pruebas obligatorias (del capítulo 5)
Programas: suma simple, bucle contador, factorial de 5, suma de un arreglo. Errores: sintaxis, registro/operando inválido, etiqueta inexistente, división por cero. Además: una prueba por operación de ALU (incluidas banderas en casos límite: 0x7FFF+1, 0−1, desplazamiento con acarreo) y una prueba de instantánea (snapshot) del componente `CpuDatapath`.

## 10. Cómo trabajar
1. Lee el prompt de la fase. 2. Escribe primero las pruebas. 3. Implementa. 4. Ejecuta `npm run typecheck && npm test`. 5. Resume en ≤10 líneas qué hiciste y qué falta. 6. Haz commit con mensaje `fase-N: descripción`.
