# EDU-32 · F0 Auditoría técnica

1 de diciembre de 2026. Base revisada: `a8bd409`, etiqueta `v0.1.0-mvp`. Esta auditoría cubre el modo principal de 32 bits, su separación del acumulador de 16 bits y las dependencias de las fases F1 a F9. Se inspeccionó el código y se ejecutaron el motor, las pruebas y la compilación con las dependencias instaladas.

## Resumen ejecutivo

- **Implementado.** CPU Von Neumann entera de 32 bits, ISA con 36 instrucciones, ensamblador de dos pasadas, memoria unificada, ejecución multiciclo y trazas por micropaso. La pantalla representa el estado y las transferencias reales con SVG, un editor, una ventana de RAM y 16 destinos de inspección. El factorial termina tras 25 instrucciones y 200 micropasos, con R2 = 120 y PC = `0x0020`.
- **Parcial.** La exploración pasa del datapath a un diálogo de componente. ALU, decodificador y banco de registros exponen datos de la instrucción. Los multiplexores describen su función. Las transferencias tienen ruta y valor, con cobertura desigual de señales internas y sin semántica uniforme de puertos. El movimiento comparte velocidad con el avance de CPU.
- **Inexistente.** Evaluador de circuitos digitales, propagación por etapas, puertas, flip-flops, laboratorio, navegación multinivel, reloj visual de hardware e historial reversible de EDU-32.
- **Prioridad para el diseño.** Conservar `CPU.stepMicro()` como frontera de ejecución. Tomar capturas de antes y después para que los circuitos y sus animaciones tengan entradas verificables. Mantener separados el estado del motor, el tiempo lógico de propagación y la presentación.

## Stack y árbol funcional

React y React DOM 18.3.1, TypeScript 5.9.3 estricto, Vite 8.3.8 con `@vitejs/plugin-react` 6.3.0, Tailwind CSS 3.4.19, PostCSS 8.5.33, Autoprefixer 10.6.2 y Vitest 5.1.0 según el lockfile. El esquema usa SVG nativo y CSS propio en el modo de 32 bits. Vite ejecuta Vitest en entorno Node. El arranque revisado usa Node 26.13.1 y npm 11.20.0.

```text
index.html → src/main.tsx       Selección del modo mediante ?modo=acumulador
src/
  core/
    edu32/
      isa.ts                   Formatos, rangos, opcodes, control y códecs
      assembler.ts             Análisis, expansión, resolución y emisión
      cpu.ts                   Estado, RAM, ciclo multiciclo y trazas
      __tests__/               ISA, ensamblador y CPU de 32 bits
    alu.ts, assembler.ts, cpu.ts, isa.ts, memory.ts, fault.ts
    process.ts, scheduler.ts   Motor y utilidades del modo histórico
  components/
    edu32/
      Edu32App.tsx             CPU de la sesión, controles, edición y temporizador
      simulatorView.ts         Captura de estado y detalle de instrucción
      Diagram.tsx, edu32.css   Rutas, nodos, resaltado y movimiento
      Inspector.tsx           Diálogo e inspectores por nodo
      MemoryPanel.tsx          RAM paginada
      ProgramEditor.tsx        Editor, resaltado y diagnósticos
      Icon.tsx                 Iconos de interfaz
    datapath/                  SVG histórico congelado
    alu-panel/, controls/, editor/, processes/, ram/, stack/
                               Interfaz de 16 bits
  App.tsx, state/CPUContext.tsx, adapters/, types/datapath.ts
                               Sesión, adaptadores y contrato históricos
  examples/                    Factorial EDU-32 y ejemplos del acumulador
tests/                         Integración de micropasos y pruebas históricas
docs/                          ISA, microarquitectura, visualización y MVP
EDU32_Prompts_Codex/             Alcance y aceptación de F0–F9
```

El modo histórico arranca en `App` con `CPUProvider` y usa su propio motor, ALU funcional de 16 bits, estado, procesos e interfaz. `buildFlow(step)` convierte su `MicroStepEvent` en etapas de flujo gráfico. `AluPanel` explica operaciones y banderas del acumulador. Son referencias de presentación con contratos y semántica propios. El directorio `src/components/datapath/` está congelado.

## Arquitectura, ISA y ciclo

- RAM de 64 KiB en `Uint8Array`, palabras de 4 bytes *little-endian* y dirección por byte. Segmentos de carga: código `0x0000–0x3FFF`, datos `0x4000–0x7FFF` y pila descendente `0x8000–0xFFFF`. SP empieza en `0x10000`. La CPU valida alineación y rango del acceso. El área de código admite escrituras como parte de la RAM unificada.
- Banco `Uint32Array` con R0–R15. R0 devuelve cero e ignora escrituras. PC, SP, IR, MAR y MDR son valores del motor. FLAGS contiene Z, N, C y V. La aritmética opera con palabras de 32 bits y aplica complemento a dos donde corresponde.
- Opcode en bits 31–26. R usa `rd[25:22]`, `rs1[21:18]`, `rs2[17:14]` y 14 bits reservados. I comparte `rd` y `rs1`, con `imm18[17:0]`. J usa `offset26[25:0]`, con signo y en palabras relativas al PC secuencial. ANDI, ORI y LUI usan inmediato sin signo. SHLI y SHRI admiten 0–31 en ensamblador. `INSTRUCTIONS`, `CONTROL_BY_MNEMONIC`, `decode`, `instructionFields` y `encodeR/I/J` son puntos de referencia para F2 y F4.
- Inventario confirmado a partir de `INSTRUCTION_LIST`: **16 R** (ADD, SUB, MUL, DIV, MOD, AND, OR, XOR, NOT, SHL, SHR, SAR, CMP, MOV, PUSH, POP), **9 I** (ADDI, ANDI, ORI, SHLI, SHRI, CMPI, LUI, LW, SW) y **11 J** (NOP, HALT, JMP, CALL, RET, BEQ, BNE, BLT, BGE, BGT, BLE). Pseudoinstrucciones `LI`, `INC`, `DEC` y `CLR`.
- `assemble(source)` analiza líneas, etiquetas y directivas `.text`, `.data`, `.word` y `.space`, fija tamaños y resuelve referencias, y emite con `encodeReal` y `encodePseudo`. `LI` usa ADDI si cabe y LUI + ORI para otros valores o una etiqueta de datos. El resultado contiene `words`, `dataBytes`, `instructions` con dirección, palabra, mnemónico y línea fuente, y `symbols`. Los diagnósticos incluyen línea, código y mensaje.

| Reloj | Ejecución real y evidencias |
| --- | --- |
| F1 | Fija la dirección de instrucción y pasa PC a MAR. Comprueba el límite de instrucciones. |
| F2 | Lee RAM hacia MDR. Emite dirección, orden de lectura, dato y `memAccess`. |
| F3 | Copia MDR a IR. |
| F4 | Actualiza PC a PC + 4 y pasa a DECODE. |
| D1 | Decodifica IR, prepara las señales por clase y emite los campos y la instrucción reconocida si es válida. |
| D2 | Captura lecturas A, B y D según operandos. Emite la selección y el dato del MUX B cuando se usa. |
| E1 | Calcula ALU o dirección efectiva, comprueba condiciones y prepara efectos pendientes. PUSH y CALL actualizan SP aquí. |
| E2 | Una lectura carga MDR, prepara registro o PC y actualiza SP en POP/RET. En una escritura carga MDR con el dato a almacenar. |
| E3 | Confirma escritura en RAM y emite `memAccess`. |
| W1 | Confirma escrituras pendientes en registros, flags y PC. Omite R0, aplica HALT, aumenta el contador y limpia temporales. |

Una instrucción típica consume ocho micropasos, una lectura nueve y una escritura diez. Un fallo puede interrumpir la secuencia. El estado global es RUNNING, HALTED o FAULT. Los fallos incluyen división por cero, opcode inválido, desalineación, rango de RAM, desbordamiento o vaciado de pila y límite de instrucciones. El fallo conserva la dirección de la instrucción. `stepMicro()` ejecuta un reloj. `step()` agrupa los relojes restantes de la fase, `stepInstruction()` llega al siguiente límite de instrucción y `run()` ejecuta hasta detenerse. `load()` copia el programa y `reset()` restaura esa imagen.

## Inventario de componentes

Referencias de esta tabla: **CPU** = `src/core/edu32/cpu.ts`; **SVG** = `src/components/edu32/Diagram.tsx` (`NODES`, `ROUTES`, `box`, `mux`, `node`); **Inspector** = `src/components/edu32/Inspector.tsx` (`InspectorContent`, `DESCRIPTIONS`, `Values`). Los datos mostrados son posteriores al micropaso salvo detalles de la instrucción acumulados por `instructionDetails()`.

| Componente | Motor y representación/inspector actual | Datos internos pendientes |
| --- | --- | --- |
| ALU y resultado | `CPU.executePhase()`, `arithmeticFlags()`, `znFlags()`, `shift()`. Símbolo ALU y cuadro de salida, que comparte su dato con el inspector. Operación, A, B, resultado y flags candidatos en `trace.alu` cuando existe. | Puertos nominales, entradas efectivas y máscara de actualización de flags, lógica por operación, selector de salida y etapas por bit. El cuadro de resultado carece de inspector propio. |
| Banco R0–R15 | `readOperands()`, `readReg()`, `writebackPhase()`. SVG muestra R1/R2 como ayuda del ejemplo. Inspector lista 16 registros, lecturas etiquetadas por puerto A/B/D y escrituras efectivas anterior/nuevo. | Índices y señales de puertos, intento de escritura a R0, decodificador de destino, habilitaciones y almacenamiento por bit. |
| PC | `fetchMicro()`, `prepareBranch()`, `writebackPhase()`; caja e inspector con valor. F4 emite incremento, W1 emite salto o retorno. | PC anterior, base secuencial, destino candidato, habilitación y entrada elegida en cada actualización. |
| SP | `executePhase()`, `memoryMicro()`; caja e inspector con puntero, ruta SP → MAR cuando corresponde. | Delta y orden anterior/nuevo, habilitación y ruta propia de actualización. El incremento de POP/RET aparece en texto y estado. |
| IR | `fetchMicro()` F3; caja e inspector con palabra de 32 bits. D1 usa esta palabra. | D/Q anterior y posterior, enable y detalle de celdas. |
| MAR | `fetchMicro()` F1 y `executePhase()` E1; caja e inspector con dirección de RAM. | Datos anterior/nuevo, selección explícita del origen y validación estructurada. |
| MDR | `fetchMicro()` F2 y `memoryMicro()` E2; caja e inspector con palabra. Recibe RAM, dato de registro o PC. | Puerto de captación, selección, habilitación y transición de valor. |
| Decodificador | `CPU.decodePhase()` y `isa.ts:decode(), instructionFields()`. Caja con mnemónico/formato e inspector de bits, rangos y valores interpretados. | Extensión de signo o cero visible, selectores, reconocimiento por puertas y datos estructurados para palabra inválida en fallo D1. |
| Control | `controlSignalsFor()` en ISA; `CPU.stepMicro()` implementa fase e índice. Caja con cantidad de booleanos verdaderos, inspector con tabla de control de la instrucción. | FSM navegable, reloj, estado anterior/siguiente, señales activas por micropaso y receptores. El contador de la caja resume la clase de instrucción. |
| Banderas | `arithmeticFlags()`, `znFlags()`, `writebackPhase()`, `branchTaken()`. Caja e inspector con Z/N/C/V arquitectónicas. La ALU muestra por separado las de su cálculo. | Banderas anteriores, máscara efectiva, transición estructurada, entradas a condición y generación por bit. |
| RAM | `readWordRaw()`, `writeWordRaw()`, `wordAccessFault()`, `fetchMicro()` y `memoryMicro()`. SVG indica capacidad. Inspector muestra el último acceso solo si pertenece al micropaso actual. `MemoryPanel` lee ocho palabras por página y puede seguir MAR o navegar por dirección y región. | Bytes y palabra previa a escritura, pistas de lanes, selección de celdas, decodificación de direcciones y memoria didáctica local. |
| Buses | `TransferPath` y emisiones de `CPU.stepMicro()`; 30 rutas SVG con tipos de datos, dirección y control. Resaltado y punto para el último reloj. | Inspector de conexión, valor visible en la ruta, ancho, puertos y reloj. Una ruta es una abstracción unidireccional y puede atravesar varios bloques. |
| MUX de direcciones | Los relojes que escriben MAR emiten `pc-mar`, `alu-mar` o `sp-mar`. Símbolo e inspector descriptivo. | Entradas, código de selección y salida tipada. La ruta activa permite identificar la fuente cuando existe. |
| MUX B de ALU | `readOperands()` emite `register-b` o `immediate-mux`, `mux-alu` y `control-mux`. Símbolo e inspector descriptivo. | Selector e inputs separados, valor sin seleccionar cuando sea aplicable, conexión a la normalización del operando real en E1. |
| MUX de escritura | `writebackPhase()` elige la fuente según `memoryDestination`: `alu-writeback` o `mdr-writeback`, seguidas de `writeback-registers`. Símbolo e inspector descriptivo. | Entradas, selector efectivo, dato latched, enable y destino. La emisión describe escrituras efectivas. |
| Cálculo de próximo PC | `fetchMicro()` F4 y `prepareBranch()`; caja e inspector descriptivo. E1 emite base y offset de salto tomado; el destino se emite al confirmar en W1. | Candidatos y resultado intermedio estructurado, operación +4 o +offset×4, rutas y dependencia de condición. |
| MUX de próximo PC | Rutas `increment-pc`, `branch-pc` y `mdr-pc` hasta PC. Símbolo e inspector descriptivo. | Selector, condiciones y candidatos, valor retenido, escritura efectiva al PC. |
| Reloj | `CPU.stepMicro()` y el índice de fase gobiernan la secuencia determinista. `Edu32App` muestra barra de fases y etiqueta del micropaso. | Señal de reloj, flancos, contador explícito de micropasos y vista de almacenamiento; el temporizador de navegador solo gobierna presentación y cadencia. |
| Temporales de instrucción | `CPU` retiene instrucción decodificada, control, operandos, efectos pendientes, PC de instrucción, memoria pendiente y petición de HALT. `clearInstructionState()` limpia al confirmar o fallar. | Representación estructurada de captura y confirmación para los inspectores de control e historial. |

## Contrato motor–interfaz y navegación

1. `Edu32App` conserva la instancia de `CPU`. El programa ensamblado contiene la imagen que carga el motor y los metadatos para editor y RAM.
2. Micropaso llama a `tick()` directamente. Ejecutar e Instrucción lo llaman por temporizador. Los tres avanzan mediante `advanceFrame(cpu, frame)`, que llama una vez a `stepMicro()` y luego a `captureFrame()`. Instrucción termina cuando aumenta el contador o se detiene la CPU.
3. `MicroTrace` extiende `StepTrace` con `micro`, `address` y `transfers`. `StepTrace` contiene fase, mensajes `microOps` y detalles opcionales `decoded`, `control`, `regReads`, `alu`, `regWrites`, `memAccess`. Cada transferencia es `{path, value: number | string}`. Ejemplos de cadenas son `ADD`, `MemRead`, `Registro` y la etiqueta de banderas. Las cadenas llevan datos o etiquetas de presentación cuyo significado depende de la ruta.
4. `captureFrame()` guarda estado público posterior y `last/current`. `advanceFrame()` reemplaza `current` en F1. `instructionDetails()` combina datos disponibles desde D1 a W1. En los relojes de transición, `last.phase` indica la fase ejecutada mientras `frame.phase` refleja la fase posterior del motor. `MemoryPanel` lee la CPU viva mediante `readWord`; el frame carece de RAM propia.
5. `Diagram` mapea `last.transfers` a geometría; pierde los valores como etiquetas de conexión porque usa solo `path`. El editor sigue `last.address` mediante el listado ensamblado. Los inspectores consultan el último frame y el resumen de instrucción.

La jerarquía existente es **arquitectura → componente**. El SVG permite abrir un diálogo con ratón, Intro o Espacio. `onInspect` pausa y escoge un `NodeId` local. Cerrar devuelve al datapath con ejecución en pausa y estado conservado. El diálogo es modal, con cierre por botón, fondo o Escape. No hay rutas de navegación, migas, enlace hijo ni vistas de circuitos, puertas o almacenamiento. La paginación de RAM es navegación propia del panel. F1 puede sustituir o ampliar el estado `inspector` con una ruta jerárquica y mantener la instancia de CPU por encima de todas las vistas. La política de pausa/reanudación debe ser explícita.

## Ejemplo reproducido de ADD

Programa ensamblado en la auditoría: `LI R2, 7`, `LI R3, 5`, `ADD R1, R2, R3`, `HALT`. Se ejecutaron los dos LI y se capturaron las ocho llamadas siguientes a `stepMicro()`. La palabra de ADD es `0x0848C000` a dirección `0x0008`, presente en `address` durante los ocho relojes. R1 era 0.

| Reloj | Transferencias reales en orden | Detalle confirmado |
| --- | --- | --- |
| F1 | `pc-mar=8` | MAR = 8. |
| F2 | `mar-ram=8`, `control-ram="MemRead"`, `ram-mdr=0x0848C000` | `memAccess={kind:"R", addr:8, value:0x0848C000}`. |
| F3 | `mdr-ir=0x0848C000` | IR recibe la palabra. |
| F4 | `increment-pc=12` | PC = `0x000C`. |
| D1 | `ir-decoder=0x0848C000`, `decoder-control="ADD"` | R, opcode 2, rd 1, rs1 2, rs2 3. `RegWrite` y `FlagsWrite` verdaderos, `ALUOp="ADD"`, demás booleanos falsos. |
| D2 | `register-a=7`, `register-b=5`, `decoder-registers="R2, R3"`, `mux-alu=5`, `control-mux="Registro"` | Lecturas A ← R2 y B ← R3. |
| E1 | `control-alu="ADD"`, `alu-result=12` | `alu={op:"ADD", a:7, b:5, result:12, flags:{Z:false,N:false,C:false,V:false}}`. R1 sigue en 0. |
| W1 | `result-flags="Z · N · C · V"`, `alu-writeback=12`, `writeback-registers=12` | `regWrites=[{reg:"R1",old:0,new:12}]`. FLAGS se confirman y el contador sube de 2 a 3. |

## Circuitos, propagación y registro temporal

La ALU de 32 bits está implementada funcionalmente en `executePhase()`, con operadores JavaScript, `Math.imul`, máscaras y helpers. El decodificador usa extracción de bits y tablas. La selección de entradas, las transiciones de estado y el almacenamiento se realizan con condiciones y mutaciones sobre campos y arreglos. Estos resultados son el oráculo de los circuitos. Un diagrama SVG o los datos de una traza no constituyen una evaluación lógica.

| Área | Datos que pueden aprovecharse | Datos o reglas que hay que definir |
| --- | --- | --- |
| Identidad temporal | Fase ejecutada, etiqueta F1–W1, dirección, número de instrucciones, estado posterior. | Identidad por sesión y secuencia creciente de micropaso, estado previo, estado posterior y siguiente transición cuando sea determinable. Definir prioridad de fallo y captura de señales. |
| ALU y flags | Operandos normalizados, `op`, resultado, flags candidatos, control de clase y estado de flags posterior. | Registrar flags previos y máscara por instrucción. Distinguir resultado de ALU, dirección efectiva y escritura arquitectónica. Definir el operando efectivo y sus bits en shifts y la entrada ausente en operaciones unarias. C en resta vale 1 si no hubo préstamo. Preservar C/V en lógica, MUL y shifts. |
| Decodificador | IR, rangos, bits crudos, valores interpretados y tabla de ISA. | Usar la palabra real capturada y seleccionar solo campos útiles para el opcode. Formalizar la vista de extensión y de opcode inválido. Probar todos los formatos y opcodes sin introducir un mapa alternativo. |
| Registros, PC, SP, IR, MAR, MDR | Valores posteriores, lecturas, escrituras efectivas, la mayoría de orígenes por ruta. | Cambios anterior/nuevo y habilitación, rechazo explícito de R0, selectores y valores de entradas. Cuando un nodo carece de señal conocida, mostrarla como indisponible. |
| Control y saltos | `control` de D1, fase del frame, condición textual y transferencias cuando aplican. | Condición estructurada con flags leídas, branch habilitado/tomado y destino candidato cuando exista, controles dinámicos de memoria, avance de estado y prioridad de actualizaciones. |
| RAM y buses | Acceso, dirección y palabra en F2/E2/E3; rutas tipadas y geometría. | Palabra anterior para reversión, bytes ordenados, puertos y direcciones de origen/destino. Limitar el circuito de RAM a región y celda seleccionadas. |

**F1.** Un modelo común puede describir nodos, puertos con ancho, conexiones dirigidas, señales y estado de almacenamiento. Evaluar las primitivas y un circuito combinacional en orden de dependencias, con criterio explícito de etapa y detección de ciclos combinacionales. Para elementos secuenciales, capturar D y enable antes del flanco y actualizar Q simultáneamente según el modelo acordado. Una etapa de propagación es una subdivisión didáctica de evaluación. No debe consumir un reloj de CPU ni representar tiempos físicos. Usar las entradas reales del micropaso y comparar la salida con la traza y el estado posterior, manteniendo las discrepancias visibles en validación.

**Laboratorio.** Debe tener su propio estado de entradas, almacenamiento y avance. Inyectar al modo de ejecución capturas de solo lectura y al laboratorio entradas editables independientes. Probar que cambiar una señal, reiniciar el circuito o mover su reloj deja invariantes CPU, RAM, temporales y contador de la sesión de ejecución.

**F7.** La vista retiene el frame y las trazas de la instrucción en curso. Reiniciar y repetir el mismo programa es determinista, como se comprobó con 200 trazas idénticas de factorial. Falta una API de captura/restauración y un historial de RAM. Para retroceder dentro de una instrucción hay que restaurar la RAM, los 16 registros, PC/SP/IR/MAR/MDR, FLAGS, estado, fallo, fase, índice, contador, PC de instrucción, decodificación, control, operandos A/B/D, escritura pendiente, PC y flags pendientes, memoria pendiente, `memoryDestination`, `haltRequested` e identidad de la imagen cargada. Guardar la palabra previa en E3 o tomar un delta en el motor. Probar que rebobinar E3, rehacer y continuar restaura también el frame, la fase y la decisión del salto. Las instantáneas completas de RAM cuestan al menos 64 KiB por micropaso de historial. Conviene evaluar puntos de control espaciados y deltas acotados, definir el descarte del futuro al continuar desde un punto anterior y limpiar historial en carga/reinicio.

## Animaciones actuales y diagnóstico

- **Mecanismo.** `Diagram.tsx:ROUTES` define recorridos ortogonales. Por debajo de los nodos se dibujan cables base y un trazo activo completo por ruta. Encima se monta un círculo de radio 4,5 con `<animateMotion begin="indefinite" fill="freeze">`; el callback `startMotion` invoca `beginElement()`. Toda ruta activa empieza durante el mismo montaje y el punto queda en su extremo al acabar. La clave del grupo de círculos es contador de instrucciones + micropaso. CSS colorea datos, direcciones y control, e ilumina los nodos asociados. `prefers-reduced-motion` oculta el círculo y conserva cables y nodos activos.
- **Duración.** `Edu32App` fija el intervalo nominal en `550 / speed` ms. `Diagram` usa `max(intervalo × 0,88, 70)` ms para cualquier ruta. Con 2× son 275 ms y 242 ms respectivamente. Con 8× son 68,75 ms y 70 ms; el mínimo del movimiento supera el intervalo antes de considerar el coste de renderizado. Con 0,5× son 1100 ms y 968 ms. El código no mide la longitud del camino ni espera a que termine el movimiento antes de ejecutar el siguiente reloj.
- **Conexiones cortas.** `alu-result` mide 22 unidades SVG y `ir-decoder` 28, frente a 476 de `pc-branch`. La duración idéntica hace que unos recorridos se lean como desplazamientos muy pequeños y otros como movimientos rápidos. En un SVG reducido, el círculo de 9 unidades y el grosor/halo ocupan una fracción importante del tramo corto. Además, el cable entero se ilumina al montar y el punto se recoloca al sustituir el grupo. A 8× hay unas cuatro muestras ideales por animación en una pantalla de 60 Hz. Estos factores explican por código la posible percepción de aparición y salto; requieren medición visual para determinar su incidencia real.
- **Sincronización y solapamiento.** F2 anima a la vez dirección, orden de lectura y dato. D2 ilumina tanto entrada al MUX B como salida a ALU. Todas las rutas pertenecen a un micropaso real; su orden en el arreglo no aporta tiempos de propagación. Los trazos superpuestos y los cruces de rutas pueden confundir el sentido. Un clic rápido en Micropaso, o la llegada del siguiente tick automático, puede reemplazar la animación antes de completarse. El resaltado sigue el frame y se conserva hasta el siguiente micropaso.
- **Pausa y cancelación.** El `useEffect` limpia el `setTimeout` cuando el modo, el frame u otros valores de los que depende cambian. Pausar o abrir el inspector detiene el avance del motor, pero el punto que ya arrancó puede acabar porque SMIL no recibe una orden de pausa. Cambiar velocidad vuelve a programar el temporizador y cambia el atributo de duración sin identidad nueva ni protocolo para el movimiento en curso. Reiniciar y cargar con éxito capturan un frame sin transferencias y desmontan el movimiento. Editar o fallar el ensamblado pausa y conserva el último frame. No existe una cola de animaciones ni un identificador de cancelación compartido.
- **Evaluación para F1.5.** Combinar iluminación progresiva direccional y pulso luminoso, con un estado estático legible tras llegar al destino. Medir longitud del camino en unidades consistentes y limitar duración con un mínimo perceptible y un máximo comprobado en pantalla. En rutas cortas, limitar el tamaño del halo y usar progresión de trazo para que siga siendo visible el sentido. Usar una duración común de lote o esperar a que termine el lote más largo si se exige que el automático muestre todas las transferencias. Definir si Micropaso rápido encola acciones o requiere que termine el lote. Una identidad de sesión y de micropaso permite cancelar animaciones antiguas al reiniciar, cargar o restaurar historial. El controlador visual puede reaccionar a pausa y velocidad sin modificar el significado de un reloj del motor. Con movimiento reducido, mantener dirección y representación estáticas.

## Hallazgos y riesgos

| Hallazgo | Evidencia e impacto | Punto de integración recomendado |
| --- | --- | --- |
| Las señales por instrucción pueden confundirse con señales del reloj actual. | En `InspectorContent('control')` y la caja de control, el valor de D1 permanece durante E y W; la lectura real de RAM en F2 se representa por transferencia. | F5 debe etiquetar el control decodificado y las señales efectivas por reloj por separado. |
| La traza está pensada para representación, con pérdidas de significado necesarias para circuitos. | `result-flags` usa una etiqueta, `flags-control` describe el resultado, `memAccess` de escritura lleva solo el dato nuevo, y los registros arquitectónicos se capturan después. Para R0 se emite un texto de escritura ignorada, sin `regWrites`. | Añadir datos tipados de forma aditiva donde el motor calcula cada efecto. Mantener el contrato usado por el SVG y cubrir regresiones de trazas. |
| El ancho y origen de las palabras requieren contexto. | `Transfer.value` mezcla palabras, direcciones, inmediatos con signo y cadenas. `trace.alu.a/b` son palabras normalizadas. En desplazamiento por registro el conteo real usa `B & 31`. En `LW/SW`, la ALU calcula EA y sus banderas de traza corresponden a las preservadas. | F1/F2 deben declarar tipo y ancho en puertos y distinguir valor del registro, candidato y entrada efectiva. |
| Una escritura a código puede desactualizar la asociación con el editor. | Se ejecutó `LI R1, 0x04000000 / SW R1, [R0 + 12] / NOP`. La palabra originalmente NOP en `0x000C` pasó a `0x04000000`; D1 reconoció HALT y la CPU finalizó. `MemoryPanel` ya contrasta la palabra viva al mostrar el mnemónico. `Edu32App.activeLine` sigue la dirección del listado original sin esa comprobación. | F4/F6 deben distinguir ensamble original de palabra realmente ejecutada. La escritura a código es válida en la ISA. |
| Falla el nivel de detalle de decodificación para opcode inválido. | `decode()` e `instructionFields()` admiten palabra sin formato, pero `decodePhase()` emite el fallo antes de adjuntar `decoded`. El inspector espera D1 incluso cuando ya se produjo. | F4 puede mostrar IR y bits crudos con el fallo real. La ISA normativa describe campos reservados y el motor decide opcode por 6 bits. Documentar la política antes de endurecer validaciones de codificación. |
| El mapa de opcodes inválidos en la prosa omite `0x1A–0x1B`. | La tabla de `docs/ISA.md` y `INSTRUCTIONS` carecen de esas dos entradas y `decode()` devuelve `spec=null`. La lista textual de no asignados en §4 las omite. | Documentar en F4/F9 sin asignar opcodes. También alinear referencias históricas a caché, pipeline y multinúcleo con el alcance aprobado. |
| El programador visual y el frame actual no sirven como historial de CPU. | `frame.current` retiene una instrucción y el panel de RAM lee el motor mutable. El temporizador se rearma desde React después de cada frame. | F1.5 y F7 requieren contratos entre captura, animación y avance. F7 debe evitar combinar una vista histórica con RAM viva. |
| Cobertura predominantemente funcional. | Vitest usa Node. Las pruebas de ISA cubren el reconocimiento de las 36 instrucciones, pero eso no prueba individualmente todas las semánticas ni la fluidez del SVG. El snapshot de datapath corresponde al acumulador. | F9 debe verificar cada instrucción y las propiedades de UI con escenarios de navegador. F1.5 necesita casos de cancelación e identidad de micropaso además del resultado arquitectónico. |

## Dependencias y puntos de integración por fase

| Fase | Punto de partida y criterio de diseño |
| --- | --- |
| F1 | Conservar `Edu32App` como dueño de la sesión y extender `NodeId`/diálogo hacia navegación jerárquica. Instalar el modelo y evaluador puro sin dependencia nueva. Validar una primitiva y un circuito de referencia por etapas, además del aislamiento del laboratorio. |
| F1.5 | Partir de `Diagram.ROUTES` y de los eventos del frame. Definir el contrato de lote, duración y cancelación antes de conectar circuitos internos. Mantener los tests del motor ajenos a la cadencia. |
| F2 y F3 | Reutilizar navegación y evaluación de F1 y animación de F1.5. Comparar ALU y flags con `trace.alu`, `control` y W1. Usar registro y habilitación del motor como referencia para flip-flops y banco. |
| F4 y F5 | Usar `isa.ts` como fuente de formatos y control. Contrastar campos con IR y transiciones con `stepMicro()`. Dependen de los contratos de señales y de almacenamiento de F1/F3. |
| F6 | Usar `MemoryPanel`, `memAccess` y rutas MAR/MDR/RAM. Limitar evaluación a región, palabra, byte o celda seleccionados. Los datos previos de RAM también sirven a F7. |
| F7 | Integrar captura/restauración en CPU y modo de visualización en el controlador. Reproducir desde las fronteras de micropaso y preservar el estado pendiente. |
| F8 y F9 | Integrar experiencia con las vistas existentes, comprobar teclado y accesibilidad, probar casos de todos los opcodes y verificar UI en navegador. Evitar sustituir el modo histórico o introducir las arquitecturas excluidas. |

## Resultados de verificación

| Comprobación | Resultado |
| --- | --- |
| `npm run typecheck` | Correcto. |
| `npm test` | 14 archivos y 235 pruebas aprobadas. Incluye ISA, ensamblador, CPU, micropasos y el modo histórico. |
| `npm run build` | Producción generada por Vite. 55 módulos, 269,24 kB de JavaScript y 25,27 kB de CSS antes de gzip. |
| Traza real de ADD | Ocho micropasos obtenidos del motor, con escritura de R1 = 12 en W1. |
| Factorial precargado | `HALTED`, 25 instrucciones, 200 micropasos, R2 = 120 y PC = `0x0020`; las 200 trazas coincidieron tras `reset()`. |
| Escritura en área de código | Verificado que el motor ejecuta HALT leído de RAM después de sustituir un NOP del programa ensamblado. |

Las comprobaciones del motor se ejecutaron sin añadir scripts al repositorio. No se ejecutó una sesión de navegador en F0. La evaluación de la fluidez, el foco y la cancelación visual procede de inspección estática y queda por reproducir interactivamente.

### Comprobaciones manuales para la siguiente intervención de interfaz

1. Arrancar `npm run dev`. Avanzar F1–F4 del factorial. Confirmar que MAR, MDR e IR se actualizan en relojes distintos y que PC cambia a `0x0004` en F4.
2. Cargar el programa ADD de la auditoría. Entrar a Decodificador en D1, Banco en D2, ALU en E1 y Banco en W1. Confirmar los valores de la tabla. Repetir el acceso con teclado y cerrar con Escape.
3. Comparar la conexión corta IR → Decodificador en D1 y el recorrido largo PC → Cálculo de próximo PC en un salto tomado, a 0,5×, 2× y 8×. Observar el sentido, los cruces y si el movimiento termina antes del siguiente reloj.
4. Durante ejecución automática, pausar, cambiar la velocidad, abrir un inspector y reiniciar. Repetir mediante clics rápidos en Micropaso y con movimiento reducido. Comprobar que cada resaltado corresponde al frame visible y que un reinicio limpia las rutas activas.
5. Terminar el factorial y confirmar 25 instrucciones y R2 = 120. Abrir `?modo=acumulador` y comprobar el avance del modo histórico por separado.

## Estado de trabajo y cierre

Al iniciar, `main` y `develop` locales y sus referencias de seguimiento apuntaban al mismo commit. Se encontraron modificaciones previas en `AGENTS.md` y `docs/EDU32_Documentacion_MVP.docx`, además de `EDU32_PROGRESS.md` y `EDU32_Prompts_Codex/` sin seguimiento. La auditoría añade este informe y registra F0 en el archivo de progreso. Los cambios locales preexistentes se preservaron. F1 queda pendiente de aprobación.
