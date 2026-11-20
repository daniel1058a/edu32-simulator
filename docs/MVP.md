# Documentación técnica del MVP de EDU-32

## Índice de contenidos

1. [Introducción](#1-introducción)
2. [Marco teórico](#2-marco-teórico)
3. [ISA EDU-32](#3-isa-edu-32)
4. [Microarquitectura](#4-microarquitectura)
5. [Ciclo de ejecución](#5-ciclo-de-ejecución)
6. [Simulación y visualización](#6-simulación-y-visualización)
7. [Arquitectura del software](#7-arquitectura-del-software)
8. [Caso de estudio del factorial](#8-caso-de-estudio-del-factorial)
9. [Validación](#9-validación)
10. [Trabajo futuro](#10-trabajo-futuro)
11. [Conclusiones y referencias bibliográficas](#11-conclusiones-y-referencias-bibliográficas)

## 1 Introducción

### 1.1 Descripción y problemática

EDU-32 es un simulador educativo de un procesador entero de 32 bits que se ejecuta en el navegador. Permite escribir un programa en ensamblador, traducirlo a palabras de máquina y observar cómo cada instrucción modifica el estado de la CPU. El diagrama muestra los registros, la memoria y las transferencias que ocurren durante cada micropaso [1].

Un programa ensamblador enumera instrucciones y operandos. Para entender su ejecución también hace falta seguir los valores intermedios, identificar qué componente produce cada dato y determinar cuándo se actualizan el contador de programa y las banderas. El factorial de cinco ilustra el problema. Entre la comparación del contador y el salto condicional intervienen la ALU, el registro de banderas y la unidad de control en momentos distintos.

### 1.2 Justificación y objetivos

La ejecución por micropasos reduce la cantidad de cambios que el estudiante debe interpretar simultáneamente. Al reunir el código fuente, su representación en memoria y las rutas que activa la CPU, el simulador permite relacionar la intención de una instrucción con sus efectos observables.

El objetivo general es explicar la ejecución de programas en una CPU entera multiciclo mediante un simulador visual basado en una arquitectura propia inspirada en RISC. Se establecen cuatro objetivos específicos.

- Relacionar los mnemónicos del ensamblador con sus campos binarios y su codificación hexadecimal.
- Identificar las funciones de los registros, la ALU, los multiplexores y la memoria durante las cuatro fases de ejecución.
- Observar por separado el cálculo de un resultado, su confirmación y los cambios del contador de programa.
- Verificar en un programa reproducible el valor final de los registros y las decisiones de salto.

### 1.3 Alcance del MVP

El producto mínimo viable abarca la ISA entera EDU-32, el ensamblador de dos pasadas, 16 registros generales, una RAM unificada de 64 KiB, la pila y una CPU que completa una instrucción antes de comenzar la siguiente. La interfaz incorpora editor, memoria paginada, controles de ejecución e inspectores de componentes. Este informe describe la ruta de 32 bits disponible por defecto. El repositorio conserva un simulador independiente de 16 bits que se abre con `?modo=acumulador` [1].

El modelo abstrae el circuito eléctrico, las latencias físicas y el consumo. La caché, el pipeline, la FPU, las interrupciones, la entrada y salida y la ejecución con varios núcleos o hilos quedan fuera del MVP. Las pruebas verifican el comportamiento del software. La utilidad para el aprendizaje se plantea como objetivo de diseño y queda pendiente de evaluación con estudiantes.

## 2 Marco teórico

### 2.1 Arquitectura de computadores y procesador

La arquitectura de computadores estudia la organización de los recursos de cómputo y los contratos que permiten utilizarlos. En un procesador, el estado incluye los registros y las banderas. Las unidades combinacionales, entre ellas la ALU y los multiplexores, producen valores a partir de las entradas presentes. La unidad de control determina qué operaciones realizar y qué valores debe almacenar cada componente. La memoria conserva instrucciones y datos y proporciona palabras a la CPU mediante operaciones de lectura y escritura [2].

### 2.2 ISA, microarquitectura, RISC y CISC

La arquitectura del conjunto de instrucciones, o ISA, establece qué instrucciones puede expresar un programa, cómo se codifican, qué operandos admiten y qué efectos producen. La microarquitectura define cómo se realiza ese contrato: por ejemplo, qué registros intermedios se usan y en qué orden se ejecutan las transferencias. Diferentes microarquitecturas pueden ejecutar los mismos binarios si respetan la misma ISA [2].

RISC (*Reduced Instruction Set Computer*) favorece operaciones regulares y la separación entre cómputo con registros y acceso explícito a memoria. CISC (*Complex Instruction Set Computer*) agrupa diseños con instrucciones y modos de operación más variados, incluidas, en muchos casos, codificaciones de longitud variable y operaciones con operandos en memoria. Son tendencias de diseño. El número de instrucciones del repertorio, por sí solo, es insuficiente para clasificar una arquitectura o predecir su rendimiento [2], [3].

### 2.3 Programa almacenado y arquitectura de von Neumann

En el modelo de programa almacenado, las instrucciones se representan como palabras que pueden residir en memoria. En una organización de von Neumann, instrucciones y datos comparten un espacio de memoria. En EDU-32, el procesador retira instrucciones de la misma RAM a la que acceden las instrucciones de carga y almacenamiento. Las zonas de código, datos y pila organizan la carga y el uso previsto de ese espacio común [1], [4].

### 2.4 Binario, hexadecimal y complemento a dos

Una palabra de 32 bits se representa con ocho dígitos hexadecimales, porque cada dígito equivale a cuatro bits. Por ejemplo, 120 decimal equivale a `0x00000078`, cuyos ocho bits de menor peso son `01111000`. Una palabra sin signo abarca desde 0 hasta 4 294 967 295. Interpretada en complemento a dos, abarca desde −2 147 483 648 hasta 2 147 483 647. El bit 31 tiene peso −2³¹ en la interpretación con signo. El patrón `0xFFFFFFFF` representa −1 con signo y 4 294 967 295 sin signo [3].

Con una palabra de ancho fijo, la suma conserva los 32 bits inferiores. Al sumar `0x7FFFFFFF` y 1, el resultado es `0x80000000`. En esa operación se activa el desbordamiento con signo aunque no salga un acarreo del bit 31. La distinción entre interpretación del patrón y resultado matemático explica por qué EDU-32 mantiene banderas separadas para acarreo y desbordamiento [1], [3].

### 2.5 Ensamblador, lenguaje máquina y ciclo de instrucción

El lenguaje ensamblador expresa operaciones con mnemónicos, nombres de registros y etiquetas. El lenguaje máquina expresa las instrucciones mediante campos de bits. El ensamblador traduce cada instrucción real a su codificación y resuelve las etiquetas antes de emitir el programa. Una pseudoinstrucción puede ocupar una o más palabras de máquina según su expansión [2].

El ciclo de instrucción comprende, en este informe, búsqueda (*FETCH*), decodificación (*DECODE*), ejecución (*EXECUTE*) y escritura del resultado (*WRITEBACK*). Una fase puede abarcar varios micropasos. Por ejemplo, EDU-32 separa la lectura de memoria y la copia de la palabra leída al registro de instrucción [1].

### 2.6 Datapath, buses y señales de control

La ruta de datos, o *datapath*, comprende las unidades, registros y conexiones por los que se calculan y transportan valores. En el modelo, los buses de datos transportan palabras, los de direcciones indican dónde se accede y las señales de control indican qué operación o selección corresponde. Una microoperación describe un cambio elemental, como `IR ← MDR`. En un mismo micropaso pueden coexistir una dirección, la orden de lectura y el dato transferido. En el simulador, esos recorridos se representan mediante eventos lógicos [1], [2].

## 3 ISA EDU-32

### 3.1 Decisiones de diseño

EDU-32 adopta instrucciones de longitud fija, tres formatos regulares y operaciones aritméticas que emplean registros o inmediatos. El acceso explícito a palabras de memoria se concentra en `LW` y `SW`, junto con los accesos implícitos de `PUSH`, `POP`, `CALL` y `RET`. Los opcodes, los formatos y los saltos basados en banderas son propios de EDU-32. RISC-V constituye un referente académico de diseño RISC con una especificación y una codificación distintas [1], [2], [5].

### 3.2 Registros y estado inicial

El banco contiene `R0` a `R15`, cada uno de 32 bits. `R0` siempre lee cero. Una escritura dirigida a él se descarta, aunque la instrucción todavía puede actualizar banderas. Los demás registros generales son escribibles. La especificación sugiere R1 para retornos, R1–R3 para argumentos, R4–R13 como temporales y R14 como posible puntero de marco. Estas convenciones orientan al programador y se aplican mediante el código que escribe [1].

**Tabla 1. Registros especiales y estado inicial.**

| Registro | Reinicio | Función |
|---|---|---|
| PC | `0x0000` | Dirección de la próxima búsqueda. Incrementa cuatro bytes en F4 y puede recibir el destino de un salto en W1. |
| SP | `0x10000` | Puntero de pila. El valor inicial indica pila vacía, justo por encima de la RAM. |
| IR | `0x00000000` | Palabra de instrucción que se entrega al decodificador. |
| MAR | `0x0000` | Dirección preparada para acceder a memoria. |
| MDR | `0x00000000` | Palabra que entra desde memoria o que se prepara para escribir en ella. |
| FLAGS | Z=N=C=V=0 | Banderas de condición que consumen los saltos condicionales. |

Los registros generales también se inicializan a cero. PC y SP no son operandos de registro válidos para el ensamblador. IR, MAR y MDR se observan desde el simulador y se modifican con las microoperaciones internas.

### 3.3 Memoria y pila

La RAM es direccionable por byte y contiene 65 536 bytes. Una instrucción o dato de palabra ocupa cuatro bytes consecutivos. Una palabra comienza en una dirección divisible por cuatro y su último byte debe permanecer dentro de la RAM. El orden es *little-endian*. La palabra `0x40400005` se guarda como `05 00 40 40` en direcciones crecientes.

**Tabla 2. Distribución de la RAM.**

| Zona | Intervalo inclusivo | Capacidad y uso |
|---|---|---|
| Código | `0x0000–0x3FFF` | 16 KiB, hasta 4096 instrucciones de `.text`. |
| Datos | `0x4000–0x7FFF` | 16 KiB, imagen inicial de `.data`. |
| Pila | `0x8000–0xFFFF` | 32 KiB. La primera escritura de pila ocurre en `0xFFFC`. |

`PUSH` y `CALL` decrementan SP antes de escribir. `POP` y `RET` leen la palabra situada en SP y lo incrementan después. El límite inferior de pila es `0x8000`. El motor valida el rango y la alineación de cada acceso de CPU. Las zonas de carga no actúan como permisos independientes. Un `SW` alineado y dentro de la RAM puede escribir incluso en la zona de código [1].

### 3.4 Formatos y campos

Los bits se numeran del 31, el más significativo, al 0. El campo `opcode` ocupa siempre seis bits. Los campos de registro ocupan cuatro bits y permiten seleccionar uno de los 16 registros. Los campos que no emplea una instrucción se emiten en cero. En particular, el ensamblador emite en cero los 14 bits reservados del formato R. El decodificador actual identifica las instrucciones por opcode y el motor no impone una comprobación general de todos los campos no usados en palabras introducidas directamente en RAM [1].

**Tabla 3. Distribución de bits por formato.**

| Formato | Campos de mayor a menor peso | Ejemplo |
|---|---|---|
| R | `opcode[31:26]`, `rd[25:22]`, `rs1[21:18]`, `rs2[17:14]`, reservado `[13:0]` | `MUL R2, R2, R1` |
| I | `opcode[31:26]`, `rd[25:22]`, `rs1[21:18]`, `imm18[17:0]` | `ADDI R1, R1, -1` |
| J | `opcode[31:26]`, `offset26[25:0]` | `JMP loop` |

El inmediato `imm18` con signo admite de −131 072 a 131 071. Las instrucciones `ANDI`, `ORI` y `LUI` admiten el rango sin signo de 0 a 262 143. `SHLI` y `SHRI` restringen el inmediato a 0–31. El `offset26` es un desplazamiento con signo, de −33 554 432 a 33 554 431 palabras. En un salto relativo, el destino se calcula como `PC secuencial + 4 × offset26`, donde PC secuencial es la dirección de la instrucción más cuatro. `NOP`, `HALT` y `RET` utilizan formato J y el ensamblador les asigna desplazamiento cero.

### 3.5 Conjunto de instrucciones soportado

Las 36 instrucciones reales asignadas en la ISA entera tienen casos de ejecución en el motor. Las tablas 4 y 5 identifican cada opcode. En la columna de banderas, el guion indica que se conservan los valores previos. Se usa `rd` como destino salvo las excepciones explícitas de `SW` y `PUSH`, donde aporta el dato fuente [1].

**Tabla 4. Instrucciones de cálculo y movimiento.**

| Opcode | Instrucción | Formato | Operación | Banderas |
|---|---|---|---|---|
| `02` | ADD | R | Suma dos registros. | ZNCV |
| `03` | SUB | R | Resta el segundo registro del primero. | ZNCV |
| `04` | MUL | R | Conserva los 32 bits bajos del producto. | ZN |
| `05` | DIV | R | Divide con signo y trunca hacia cero. | — |
| `06` | MOD | R | Calcula el resto, que toma el signo del dividendo si el resto es distinto de cero. | — |
| `07` | AND | R | Conjunción bit a bit. | ZN |
| `08` | OR | R | Disyunción bit a bit. | ZN |
| `09` | XOR | R | Disyunción exclusiva bit a bit. | ZN |
| `0A` | NOT | R | Complemento bit a bit de `rs1`. | ZN |
| `0B` | SHL | R | Desplazamiento lógico a la izquierda. | ZN |
| `0C` | SHR | R | Desplazamiento lógico a la derecha. | ZN |
| `0D` | SAR | R | Desplazamiento a la derecha con signo. | ZN |
| `0E` | CMP | R | Compara dos registros mediante resta. | ZNCV |
| `0F` | MOV | R | Copia `rs1` al destino. | — |
| `10` | ADDI | I | Suma `rs1` e inmediato con signo. | ZNCV |
| `11` | ANDI | I | AND con inmediato sin signo. | ZN |
| `12` | ORI | I | OR con inmediato sin signo. | ZN |
| `13` | SHLI | I | Desplazamiento lógico izquierdo por constante. | ZN |
| `14` | SHRI | I | Desplazamiento lógico derecho por constante. | ZN |
| `15` | CMPI | I | Compara `rs1` con el inmediato mediante resta. | ZNCV |
| `16` | LUI | I | Coloca `imm18` en los bits 31 a 14. | — |

En `DIV` y `MOD`, el divisor cero produce `DIV_BY_ZERO`. En `SHL`, `SHR` y `SAR`, el motor usa los cinco bits de menor peso de `rs2` para determinar la distancia. `CMP` y `CMPI` descartan el resultado numérico tras preparar las banderas.

**Tabla 5. Instrucciones de memoria, pila y control.**

| Opcode | Instrucción | Formato | Operación o condición |
|---|---|---|---|
| `00` | NOP | J | Completa el ciclo sin cambiar registros de propósito general ni banderas. |
| `01` | HALT | J | Termina la ejecución en W1. |
| `18` | LW | I | Carga en `rd` la palabra de `[rs1 + imm18]`. |
| `19` | SW | I | Escribe el contenido de `rd` en `[rs1 + imm18]`. |
| `1C` | PUSH | R | Apila el contenido de `rd`. |
| `1D` | POP | R | Desapila una palabra hacia `rd`. |
| `20` | JMP | J | Salta al destino relativo. |
| `21` | CALL | J | Apila el PC secuencial y salta al destino relativo. |
| `22` | RET | J | Desapila una dirección y la transfiere a PC. |
| `23` | BEQ | J | Toma el salto cuando Z=1. |
| `24` | BNE | J | Toma el salto cuando Z=0. |
| `25` | BLT | J | Toma el salto cuando N≠V. |
| `26` | BGE | J | Toma el salto cuando N=V. |
| `27` | BGT | J | Toma el salto cuando Z=0 y N=V. |
| `28` | BLE | J | Toma el salto cuando Z=1 o N≠V. |

Las instrucciones de la tabla 5 conservan las banderas. Los opcodes `30` a `37` están reservados en la especificación para una eventual FPU. Los demás huecos son `17`, `1A–1B`, `1E–1F`, `29–2F` y `38–3F`. Si alguno de esos opcodes, incluidos los reservados, llega a D1, el motor actual registra `INVALID_OPCODE`.

### 3.6 Pseudoinstrucciones y direccionamiento

**Tabla 6. Expansión de pseudoinstrucciones.**

| Pseudoinstrucción | Expansión | Palabras |
|---|---|---|
| `LI rd, v` con inmediato corto | `ADDI rd, R0, v` cuando el valor cabe en `imm18` con signo. | 1 |
| `LI rd, v` con inmediato largo o etiqueta | `LUI rd, v >>> 14`, seguido de `ORI rd, rd, v & 0x3FFF` sobre el patrón de 32 bits. | 2 |
| `INC rd` | `ADDI rd, rd, 1` | 1 |
| `DEC rd` | `ADDI rd, rd, -1` | 1 |
| `CLR rd` | `MOV rd, R0` | 1 |

El direccionamiento por registro obtiene el operando del banco, como en `ADD R3, R1, R2`. El inmediato lo obtiene de la instrucción, como en `ADDI R3, R1, 4`. `LW` y `SW` calculan una dirección efectiva sumando un registro base y un inmediato con signo. Se aceptan `[R1]`, `[R1 + 4]` y `[R1 - 4]`. Los saltos relativos aceptan etiqueta o desplazamiento numérico expresado en palabras. Las instrucciones de pila emplean SP de manera implícita y `RET` obtiene el destino desde la pila.

### 3.7 Banderas de estado

- **Z** indica que la palabra resultante vale cero. **N** refleja su bit 31.
- **C** indica acarreo de salida en una suma. En `SUB`, `CMP` y `CMPI` indica ausencia de préstamo, es decir, el primer operando es mayor o igual al segundo en la comparación sin signo.
- **V** indica desbordamiento de la operación con signo. Las comparaciones ordenadas con signo usan N y V juntas. Por ejemplo, `BLT` toma el salto cuando N≠V.

`ADD`, `SUB`, `ADDI`, `CMP` y `CMPI` actualizan las cuatro banderas. Las operaciones lógicas, `MUL` y los desplazamientos actualizan Z y N y conservan C y V. Por ejemplo, en `0xFFFFFFFF + 1`, Z y C se activan y V permanece cero. Las banderas calculadas en E1 se confirman en W1.

### 3.8 Ensamblador de dos pasadas

En la primera pasada, el ensamblador elimina comentarios que comienzan con punto y coma, reconoce etiquetas y directivas y asigna direcciones a código y datos. Los mnemónicos y registros se reconocen sin distinguir mayúsculas de minúsculas. Las etiquetas sí las distinguen. El análisis acepta literales decimales, hexadecimales y binarios. La sección inicial es `.text`. En `.data`, `.word` emite una o más palabras de 32 bits y `.space` reserva un múltiplo de cuatro bytes inicializados a cero. La expansión de `LI` con etiqueta ocupa siempre dos palabras, lo que permite fijar las direcciones antes de conocer su valor.

En la segunda pasada se resuelven referencias, se calculan desplazamientos relativos y se codifican las palabras. Para una etiqueta de salto, el desplazamiento es `(destino − (dirección + 4)) / 4`. El ensamblador devuelve `words`, `dataBytes`, `labels` e `instructions`. Cada entrada de `instructions` conserva la dirección, la palabra, la línea de origen, el texto y el mnemónico real. En caso de error se devuelven diagnósticos con línea, código y mensaje. La interfaz conserva el último programa válido si el nuevo texto no se puede cargar.

## 4 Microarquitectura

### 4.1 Ruta de direcciones y memoria

La figura 1 resume la búsqueda de instrucciones y los accesos a memoria. La ALU genera la dirección para `LW` y `SW`. El SP aporta la dirección para operaciones de pila. La unidad de control distingue la lectura de la escritura y el MDR retiene la palabra. El sentido de la transferencia entre RAM y MDR depende de la operación.

```mermaid
%%{init: {"theme":"neutral"}}%%
flowchart TD
    PC["PC"] --> MX["MUX de dirección"]
    SP["SP"] --> MX
    EA["ALU / dirección efectiva"] --> MX
    MX --> MAR["MAR"]
    MAR -->|Dirección| RAM["RAM"]
    CTRL["Unidad de control"] -.->|Lectura o escritura| RAM
    RAM -->|Lectura| MDR["MDR"]
    MDR -->|Escritura| RAM
    MDR -->|Búsqueda| IR["IR"]
```

**Figura 1. Rutas de dirección, palabra y control de memoria. Elaboración propia a partir del motor.**

**Tabla 7. Entradas, salidas y función de los componentes de memoria y secuenciación.**

| Componente | Entradas y selección | Salidas y funcionamiento |
|---|---|---|
| PC | PC + 4, destino relativo o palabra de retorno desde MDR. | Alimenta MAR en F1 y el cálculo de destino en E1. El PC secuencial también puede alimentar MDR para `CALL`. |
| SP | Valor previo ±4 según la operación de pila. | Proporciona la dirección a MAR. Disminuye en E1 para `PUSH` y `CALL`. Aumenta en E2 para `POP` y `RET`. |
| IR | Palabra leída a través de MDR en F3. | Entrega la instrucción al decodificador en D1. |
| MAR | PC, dirección efectiva de la ALU o dirección de pila. | Sostiene la dirección de la palabra que se accede. La vista de memoria puede seguir su valor. |
| MDR | RAM en una lectura, registro fuente o PC secuencial al preparar una escritura. | Envía palabras a IR, RAM, selección de escritura de registros o selección del próximo PC. |
| RAM | Dirección de MAR, palabra de MDR para escrituras y orden de acceso. | Devuelve la palabra a MDR cuando se lee. En escritura, descompone el dato en cuatro bytes. |

### 4.2 Decodificación, cálculo y confirmación

El decodificador extrae opcode, registros e inmediato o desplazamiento a partir del IR. La tabla de ISA relaciona el opcode con su formato y clase. En D2 se capturan los operandos usados. En términos didácticos, el MUX B escoge el registro B o el inmediato. Para saltos relativos, un bloque separado muestra el cálculo del próximo PC.

```mermaid
%%{init: {"theme":"neutral"}}%%
flowchart TD
    IR["IR"] --> DEC["Decodificador"]
    DEC -.-> UC["Unidad de control"]
    DEC --> BR["Banco de registros"]
    DEC -->|Inmediato| MB["MUX B"]
    BR -->|B| MB
    BR -->|A| ALU["ALU"]
    MB --> ALU
    UC -.-> ALU
    ALU --> RES["Resultado temporal"]
    RES --> FL["FLAGS"]
    FL -.-> UC
    RES --> WB["MUX de escritura"]
    MDR["MDR"] --> WB
    WB -->|Escritura en W1| BR
```

**Figura 2. Decodificación, selección de operandos, cálculo de ALU y escritura en el banco. Elaboración propia.**

**Tabla 8. Entradas, salidas y función de los componentes de cálculo y control.**

| Componente | Entradas y selección | Salidas y funcionamiento |
|---|---|---|
| Banco de registros | Índices decodificados y dato de escritura. | Puertos lógicos A y B para `rs1` y `rs2`. D lee `rd` para `SW` o `PUSH`. En W1, escribe `rd` si procede y si el destino es distinto de R0. |
| Decodificador | Los 32 bits de IR y la tabla de ISA. | Mnemónico, formato, campos de registro e inmediato o desplazamiento interpretado. Emite los campos que usa el inspector. |
| Unidad de control | Instrucción decodificada y banderas en saltos condicionales. | Señales que describen la clase de operación, selección de operandos y escrituras. El motor combina la tabla con la lógica de fase. |
| ALU | Operandos A y B, inmediato seleccionado y `ALUOp`. | Resultado entero, dirección efectiva en `LW` y `SW`, o banderas candidatas. |
| MUX de dirección | PC, SP o dirección efectiva. | Valor para MAR. La fuente depende de la fase y de la clase de instrucción. |
| MUX B | Operando B del banco o inmediato de IR. | Segundo operando conceptual de ALU. La traza resalta la selección cuando corresponde. |
| MUX del próximo PC | PC secuencial, destino relativo o MDR. | Dirección para PC en F4 o W1. |
| MUX de escritura | Resultado de ALU o dato leído a MDR. | Palabra que se envía al banco en W1. |
| Resultado temporal | Resultado calculado en E1. | El trazado muestra `alu.result`. Cuando existe una escritura al banco, el motor prepara el dato en `pendingRegWrite`. |
| FLAGS | Banderas candidatas y control de escritura. | Estado persistente Z, N, C y V que el control consulta en saltos. Se confirma en W1. |

El bloque visual «Resultado ALU» funciona como registro temporal en el diagrama. En la implementación, el estado necesario para confirmar la instrucción se guarda en `pendingRegWrite`, `pendingFlags` y `pendingPc`, según el caso. El resultado visible proviene de la traza de ALU, incluso para comparaciones que descartan el valor aritmético. Por eso el diagrama puede mostrar una resta de `CMP` aunque el banco de registros permanezca igual.

### 4.3 Buses y convenciones de las figuras

Las flechas continuas de las figuras representan el flujo de valores. Una etiqueta «Dirección» indica que el recorrido identifica una posición de memoria. Las flechas discontinuas representan señales o decisiones de control. El dibujo simplifica el cableado mediante rutas dirigidas. Por ejemplo, el acceso de memoria puede activar simultáneamente MAR → RAM, la orden de lectura y RAM → MDR. Las figuras describen dependencias funcionales. El código implementa selecciones y transferencias como operaciones de software [1].

## 5 Ciclo de ejecución

### 5.1 Microoperaciones por fase

La CPU completa el ciclo de una instrucción antes de iniciar el de la siguiente. Cada llamada a `stepMicro()` produce una traza del micropaso ejecutado. El índice de micropaso avanza dentro de la fase y vuelve al inicio cuando cambia de fase.

**Tabla 9. Efectos observables de cada micropaso.**

| Fase | Reloj | Microoperaciones |
|---|---|---|
| FETCH | F1 | Captura la dirección de la instrucción en curso. Copia el PC en MAR. |
| FETCH | F2 | Valida MAR y lee una palabra de RAM hacia MDR. Emite dirección, lectura y dato. |
| FETCH | F3 | Copia MDR a IR. |
| FETCH | F4 | Incrementa PC en cuatro bytes. |
| DECODE | D1 | Reconoce el opcode, interpreta campos y obtiene las señales de control. Un opcode sin asignar causa fallo. |
| DECODE | D2 | Lee los registros utilizados. Emite la ruta del inmediato o del operando B cuando corresponde. |
| EXECUTE | E1 | Opera la ALU, prepara una dirección de memoria o evalúa un salto según la instrucción. |
| EXECUTE | E2 | Para una lectura, RAM entrega la palabra a MDR. Para una escritura, MDR recibe el dato que se escribirá. |
| EXECUTE | E3 | Para una escritura, confirma la palabra de MDR en RAM. |
| WRITEBACK | W1 | Confirma las escrituras pendientes a registros, banderas o PC. Aplica `HALT` y contabiliza la instrucción completada. |

Las instrucciones sin acceso a memoria de datos pasan de E1 a W1. Las lecturas añaden E2. Las escrituras añaden E2 y E3. Un `SW` modifica RAM en E3. W1 completa su ciclo sin repetir esa escritura.

### 5.2 Señales de control

**Tabla 10. Señales seleccionadas en la decodificación.**

| Señal | Significado en EDU-32 |
|---|---|
| `RegWrite` | Habilita la preparación de una escritura al banco. El destino R0 se descarta. |
| `ALUSrc` | Distingue inmediato de registro en la selección de operando de ALU. |
| `ALUOp` | Operación canónica, por ejemplo ADD, SUB o MUL. |
| `FlagsWrite` | Autoriza confirmar las banderas calculadas. |
| `MemRead`, `MemWrite` | Describen el acceso a memoria de la instrucción. La búsqueda en F2 emite su propia señal de lectura. |
| `MemToReg` | Identifica la clase cuya lectura se dirige al banco, como `LW` o `POP`. |
| `Branch`, `Jump` | Distinguen saltos condicionales e incondicionales en la tabla. |

La tabla de control describe la intención de la instrucción. La máquina de fases ejecuta las operaciones efectivas. Por ejemplo, `MemWrite` identifica una instrucción que escribirá memoria, pero la escritura y su evento se producen en E3. El mismo criterio permite mostrar en D1 las señales de una instrucción antes de que aparezcan sus efectos.

### 5.3 Recorridos representativos

- **Cálculo por registros.** `MUL R2, R2, R1` lee R2 por A y R1 por B. La ALU produce el producto en E1. W1 confirma R2 y actualiza Z y N.
- **Cálculo inmediato.** `ADDI R1, R1, -1` lee R1 por A y usa el inmediato interpretado como −1 en B. En W1 se escribe R1 y se confirman las cuatro banderas.
- **Comparación.** `CMPI R1, 1` calcula R1 menos uno y prepara las banderas. W1 actualiza FLAGS sin escribir un registro general.
- **Carga.** `LW R2, [R1 + 4]` calcula la dirección en E1 y la copia a MAR. RAM suministra la palabra a MDR en E2. W1 escribe el valor de MDR en R2.
- **Almacenamiento.** `SW R2, [R1 + 4]` lee R2 por el puerto D. E1 prepara MAR, E2 copia a MDR el valor capturado y E3 escribe RAM.
- **Subrutina.** `CALL` conserva el PC secuencial como dato de escritura, decrementa SP y usa esa dirección en MAR. E3 escribe el retorno y W1 aplica el salto. `RET` lee el retorno de RAM en E2, incrementa SP en ese micropaso y actualiza PC en W1.

### 5.4 Saltos, bucles y fallos

Un salto condicional lee las banderas ya confirmadas. Si se toma, el destino se prepara en E1 y se copia a PC en W1. Si no se toma, permanece el valor de F4. Un salto hacia una dirección menor permite volver a ejecutar el cuerpo de un bucle. En el factorial, `BLE` permite salir y `JMP` vuelve a la comparación. El PC visible puede apuntar a una instrucción distinta de la que aparece en IR desde F4 en adelante. La traza conserva la dirección de la instrucción en curso para distinguir ambos valores.

Los fallos de CPU registran `code` y `pc` y detienen el avance. El motor distingue división por cero, opcode inválido, acceso desalineado, acceso fuera de rango, desbordamiento y subdesbordamiento de pila y límite de ejecución. Un destino fuera de RAM se manifiesta al intentar buscar la siguiente palabra. El límite predeterminado de ejecución continua y del paso usado por la interfaz es de 100 000 instrucciones completadas.

## 6 Simulación y visualización

### 6.1 Representación gráfica y animación

`Diagram.tsx` dibuja un SVG interactivo con bloques para los componentes, trayectos ortogonales y valores actuales. Cada identificador de transferencia se asocia con una geometría de ruta, un tipo de bus y los componentes que conecta. En la interfaz, el turquesa identifica datos, el ámbar direcciones y el violeta control. El trazo de control es discontinuo. Las rutas activas se muestran con mayor grosor y opacidad. Un punto recorre cada ruta activa mediante `animateMotion`. Con la preferencia del sistema de movimiento reducido, se ocultan los puntos y el trazo activo sigue visible [1], [6].

La interfaz tiene un acabado visual inspirado en los años noventa con fondo verde azulado, paneles grises y barras de título azul oscuro. El color del bus y la animación identifican el tipo y sentido de una transferencia. La palabra viaja como un solo símbolo visual. Esta abstracción conserva el valor y la dirección funcional sin representar por separado las 32 líneas de bits, las transiciones eléctricas o las demoras de propagación.

### 6.2 Sincronización con el motor

El diagrama y la traza corresponden al mismo paso. La CPU cambia su estado y devuelve un `MicroTrace`. `advanceFrame()` reúne esa traza con una captura del estado posterior. React presenta las rutas de la última traza, los valores de los registros y el contenido de memoria consultado en el motor. Al comenzar F1, los detalles acumulados de la instrucción anterior se sustituyen por los de la nueva [1], [7].

```mermaid
%%{init: {"theme":"neutral"}}%%
flowchart TD
    UI["Controles / temporizador"] --> STEP["CPU.stepMicro"]
    STEP --> T["MicroTrace y estado de CPU"]
    T --> F["SimulatorFrame"]
    F --> D["Diagrama y animación SVG"]
    F --> P["Editor e inspectores"]
    F --> M["Panel de memoria"]
```

**Figura 3. Del micropaso del motor a su representación en React. Elaboración propia.**

### 6.3 Controles e inspección

**Ejecutar** programa micropasos sucesivos. **Pausar** detiene la programación de nuevos micropasos y conserva el estado. **Instrucción** avanza con el temporizador hasta que se completa la instrucción en curso o se detecta un estado final. **Micropaso** invoca un solo avance. Las velocidades disponibles son 0,5×, 1×, 2×, 4× y 8×. El intervalo programado es `550 / velocidad` milisegundos. Esta escala mide el ritmo de presentación, que depende del temporizador del navegador.

**Ensamblar** carga el programa válido y restablece la CPU. Los cambios de texto suspenden el avance hasta que se ensambla el nuevo programa o se recupera el texto cargado. **Reiniciar** restaura el último programa cargado. **Factorial de 5** recupera el ejemplo incluido. El panel de RAM muestra ocho palabras por página y puede seguir MAR o navegar por código, datos, pila y direcciones introducidas por el usuario.

Se abre un inspector al seleccionar un componente del diagrama y la ejecución se pausa. El decodificador separa los campos de los formatos R, I y J. La ALU muestra operandos, operación, resultado y banderas de salida. El banco muestra R0–R15 y las lecturas y escrituras de la instrucción en curso. Los demás bloques ofrecen información contextual, como el valor de un registro especial, las señales decodificadas o la descripción de un multiplexor. El MVP conserva la instrucción actual en la vista y permite consultarla hasta el siguiente F1.

## 7 Arquitectura del software

### 7.1 Tecnologías y organización

TypeScript con comprobación estricta tipa la ISA, las trazas y los componentes. El motor usa `Uint32Array` para los registros y `Uint8Array` para la RAM. Las operaciones normalizan los resultados a patrones de 32 bits. React 18 administra la interacción y la actualización de la vista. Vite sirve el proyecto y genera el sitio estático de producción. El diagrama utiliza SVG y CSS. Tailwind CSS forma parte de la configuración de estilos del repositorio y el tema del modo de 32 bits se define en `edu32.css`. Vitest ejecuta las pruebas automatizadas.

**Tabla 11. Responsabilidades de los módulos principales.**

| Ruta | Responsabilidad |
|---|---|
| `src/main.tsx` | Monta EDU-32 por defecto y selecciona el modo de acumulador cuando corresponde. |
| `src/core/edu32/isa.ts` | Constantes, repertorio, señales, codificación y decodificación. |
| `src/core/edu32/assembler.ts` | Análisis de fuente, asignación de direcciones, expansión de pseudoinstrucciones y emisión de código y datos. |
| `src/core/edu32/cpu.ts` | Memoria, registros, fases de CPU, operaciones, fallos y trazas. |
| `src/components/edu32/Edu32App.tsx` | Orquesta carga, cadencia de avance, pausa, reinicio y selección del inspector. |
| `src/components/edu32/simulatorView.ts` | Captura el estado observable y agrega los detalles de la instrucción en curso. |
| `src/components/edu32/Diagram.tsx` | Asocia las transferencias con trayectos SVG y dibuja el datapath. |
| `ProgramEditor.tsx`, `MemoryPanel.tsx`, `Inspector.tsx` | Presentan el código, la ventana de RAM y la información de cada componente. |
| `src/examples/edu32-factorial.asm` | Fuente ensamblador del caso de estudio que abre la aplicación. |
| `src/core/edu32/__tests__/` y `tests/edu32-microsteps.test.ts` | Prueban ISA, ensamblador, CPU y transferencias observables. |

### 7.2 Estado y contrato de eventos

El núcleo de 32 bits es TypeScript sin dependencias de React ni del DOM. Una instancia de `CPU` conserva memoria, registros, fase, reloj de la instrucción y efectos pendientes. `load()` copia la imagen ensamblada y `reset()` restaura el estado inicial. Además de `stepMicro()`, la API ofrece `step()` para completar el resto de una fase, `stepInstruction()` para completar el resto de una instrucción y `run()` para ejecutar hasta terminación, fallo o límite.

`MicroTrace` contiene `phase`, `micro`, `address`, `microOps` y `transfers`. Los campos opcionales incluyen decodificación, señales de control, lecturas de registros, cálculo de ALU, escrituras y acceso a memoria. Una transferencia consta de una ruta tipada y de un valor numérico o textual. Una escritura incluye registro, valor anterior y valor nuevo. La interfaz conserva un `SimulatorFrame` derivado y usa la traza para decidir qué representar. La decodificación, los cálculos y las condiciones de salto se resuelven en el motor.

## 8 Caso de estudio del factorial

### 8.1 Código y propósito

Para un entero positivo n, el factorial es el producto de los enteros de 1 a n. El ejemplo incluido parte de `R1=5` y del acumulador del algoritmo `R2=1`. Mientras el contador sea mayor que uno, multiplica R2 por R1 y reduce R1 en una unidad. El caso se reproduce con `src/examples/edu32-factorial.asm` [1].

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

### 8.2 Traducción a lenguaje máquina

Las dos apariciones de `LI` son inmediatos cortos y se convierten en `ADDI` con R0. La etiqueta `loop` se resuelve a `0x0008` y `fin` a `0x001C`. Las palabras son las verificadas por el ensamblador para el programa de referencia.

**Tabla 12. Codificación del factorial de cinco.**

| Dirección | Palabra de máquina | Instrucción emitida | Efecto |
|---|---|---|---|
| `0x0000` | `0x40400005` | `ADDI R1, R0, 5` | Inicializa el contador. |
| `0x0004` | `0x40800001` | `ADDI R2, R0, 1` | Inicializa el producto. |
| `0x0008` | `0x54040001` | `CMPI R1, 1` | Fija las banderas de comparación. |
| `0x000C` | `0xA0000003` | `BLE fin` | Salta al final si R1 ≤ 1. |
| `0x0010` | `0x10884000` | `MUL R2, R2, R1` | Acumula el producto. |
| `0x0014` | `0x4047FFFF` | `ADDI R1, R1, -1` | Decrementa el contador. |
| `0x0018` | `0x83FFFFFB` | `JMP loop` | Regresa a la comparación. |
| `0x001C` | `0x04000000` | `HALT` | Detiene la ejecución. |

Por ejemplo, en `MUL R2, R2, R1`, los campos en orden son `000100 0010 0010 0001 00000000000000`. Los dos campos con valor 2 especifican el destino y el primer operando, y el campo con valor 1 especifica el segundo operando. La codificación es `0x10884000`.

### 8.3 Bucle, banderas y evolución de los registros

```mermaid
%%{init: {"theme":"neutral"}}%%
flowchart TD
    IN["Inicializar R1 y R2"] --> CMP["CMPI R1, 1"]
    CMP --> CON{"¿R1 ≤ 1?"}
    CON -->|Sí| H["HALT"]
    CON -->|No| M["MUL R2, R2, R1"]
    M --> S["ADDI R1, R1, -1"]
    S --> J["JMP loop"]
    J --> CMP
```

**Figura 4. Flujo de control del factorial con prueba al comienzo del bucle. Elaboración propia.**

**Tabla 13. Evolución de R1 y R2 durante el ejemplo.**

| Comprobación | R1 al entrar | R2 al entrar | Decisión de BLE | R1 y R2 al cerrar el paso |
|---|---|---|---|---|
| Primera | 5 | 1 | Continúa | R1=4, R2=5 |
| Segunda | 4 | 5 | Continúa | R1=3, R2=20 |
| Tercera | 3 | 20 | Continúa | R1=2, R2=60 |
| Cuarta | 2 | 60 | Continúa | R1=1, R2=120 |
| Quinta | 1 | 120 | Salta a `fin` | R1=1, R2=120 |

Las primeras cuatro comparaciones dejan Z=0, N=0 y V=0. La quinta obtiene cero y activa Z. En virtud de la condición `Z=1 o N≠V`, `BLE` se toma en esa comprobación. Por consiguiente, se ejecutan cuatro multiplicaciones y cinco comparaciones. Las escrituras observadas en R2, incluida su inicialización, son 1, 5, 20, 60 y 120.

### 8.4 Evolución del PC y resultado

En la instrucción `BLE` de `0x000C`, F4 deja la dirección secuencial `0x0010`. Cuando se toma el salto, el offset +3 produce `0x0010 + 3 × 4 = 0x001C` y W1 actualiza PC. Cuando no se toma, se ejecuta `MUL` en la dirección secuencial. En `JMP`, la base es `0x001C` y el offset −5 produce `0x0008`. Esa actualización ocurre cuatro veces. La secuencia observada de destinos escritos por salto es `0x0008, 0x0008, 0x0008, 0x0008, 0x001C`.

El resultado matemático esperado es 5 × 4 × 3 × 2 × 1 = 120. El simulador obtuvo **R2 = 120**, equivalente a **`0x00000078`**, en estado `HALTED` tras 25 instrucciones. El PC acaba en `0x0020` porque F4 ya lo incrementó al buscar `HALT` en `0x001C`. R1 queda en 1. La búsqueda del programa lee RAM, y el algoritmo conserva contador y producto en registros durante el cálculo.

## 9 Validación

### 9.1 Pruebas unitarias y funcionales

**Tabla 14. Evidencias de validación por componente.**

| Nivel | Evidencia | Comportamiento verificado |
|---|---|---|
| ISA | `src/core/edu32/__tests__/isa.test.ts` | Mapa de memoria, rangos, tabla de instrucciones, señales y codificación y decodificación. |
| Ensamblador | `src/core/edu32/__tests__/assembler.test.ts` | Vectores hexadecimales, ocho palabras del factorial, pseudoinstrucciones, secciones, etiquetas y diagnósticos. |
| Motor | `src/core/edu32/__tests__/cpu.test.ts` | Factorial, suma, bucle contador, suma de arreglo, pila, retorno, R0, banderas, fallos y reinicio. |
| Micropasos | `tests/edu32-microsteps.test.ts` | Secuencia MAR–MDR–IR–PC, transferencias de memoria, lecturas, escrituras y destinos del factorial. |
| Integración en navegador | Ejecución del ejemplo en la interfaz de 32 bits del MVP. | Estado «Finalizado», 25 instrucciones y R2=120. |

La verificación del repositorio ejecutó `npm run typecheck`, `npm test` y `npm run build` correctamente. Vitest registró **235 pruebas aprobadas en 14 archivos**. El total incluye las pruebas de los modos de 32 y 16 bits. Para reproducir el caso funcional, se puede cargar **Factorial de 5** y pulsar **Ejecutar**. En modo **Micropaso**, los cuatro primeros avances permiten observar MAR, MDR, IR y el incremento del PC antes de la decodificación.

### 9.2 Alcance de la validación y limitaciones

Las pruebas unitarias y funcionales comprueban los contratos seleccionados de codificación y ejecución. La comprobación en navegador confirma la integración del ejemplo y los controles visuales probados. Quedan fuera de esta validación una comprobación formal de todas las combinaciones binarias, la comparación con hardware y una evaluación de usabilidad con participantes.

La interfaz retiene el detalle de la instrucción en curso y muestra una ventana de memoria. El historial navegable de toda la ejecución y la exportación de trazas quedan pendientes. La asociación de línea de fuente parte del programa ensamblado original. Si se modifica una palabra de código en RAM mediante `SW`, esa relación conserva la dirección de origen inicial. El panel de memoria muestra el mnemónico original únicamente cuando coincide la palabra en memoria.

## 10 Trabajo futuro

### 10.1 Inspectores y repertorio de instrucciones

Los inspectores actuales ya exponen campos, operandos y registros. Una ampliación útil sería mostrar las entradas y salidas de todos los multiplexores, el estado pendiente antes de W1 y un historial filtrable por fase, dirección o registro. Eso permitiría comparar el efecto inmediatamente anterior y posterior de una instrucción.

Una extensión de ISA podría incorporar accesos de byte o media palabra y comparaciones ordenadas sin signo. Para hacerlo se necesitaría definir codificación, signo, alineación y banderas, y luego actualizar ensamblador, motor y pruebas. La FPU es otra extensión posible y cuenta con opcodes reservados. El conjunto entero asignado de la versión actual ya está soportado.

### 10.2 Caché, pipeline y ejecución concurrente

Una jerarquía de caché requeriría modelar líneas, etiquetas, aciertos, fallos y políticas de escritura, con trazas que distingan accesos en cada nivel. Un pipeline exigiría estados propios por etapa, manejo de riesgos de datos y control y representación de varias instrucciones simultáneas. Ambos cambios requieren decidir cómo se mide el tiempo simulado y cómo se preservan los resultados arquitectónicos.

La ejecución con varios núcleos o hilos requeriría contextos y PCs diferenciados, reglas de acceso a memoria compartida y mecanismos de sincronización. Una extensión de demostraciones podría incluir sumas de arreglos, búsqueda, llamadas anidadas y programas que hagan visibles las banderas y los fallos. Algunas de esas operaciones ya se ejercitan como pruebas del núcleo y podrían prepararse como ejemplos seleccionables en la interfaz de 32 bits.

## 11 Conclusiones y referencias bibliográficas

### 11.1 Conclusiones

EDU-32 permite seguir una instrucción desde su texto ensamblador hasta sus efectos sobre registros, banderas, PC y RAM. La separación entre la ISA, el motor y el diagrama permite explicar cada nivel con evidencia de la misma ejecución. La estructura multiciclo hace visibles la retención temporal de palabras en MDR e IR y la confirmación de registros y PC en WRITEBACK.

El caso del factorial conecta la codificación de los desplazamientos relativos con el comportamiento del bucle. La traza corresponde a 25 instrucciones completadas, cuatro retornos al comienzo del bucle y una salida por `BLE`, con el resultado esperado de 120 en R2. El MVP ofrece una base verificable para estudiar ejecución secuencial y para extender la visualización a nuevos modelos de memoria o concurrencia.

### 11.2 Referencias bibliográficas

[1] EDU-32, «Código fuente y especificación del simulador EDU-32», repositorio de trabajo `ProyectoArqui`, rev. `14b5114`, 2026. Archivos `docs/ISA.md`, `src/core/edu32/`, `src/components/edu32/` y `src/examples/edu32-factorial.asm`.

[2] D. A. Patterson y J. L. Hennessy, *Computer Organization and Design RISC-V Edition: The Hardware/Software Interface*, 2.ª ed. Morgan Kaufmann, 2020. [En línea]. Disponible en [Elsevier](https://shop.elsevier.com/books/computer-organization-and-design-risc-v-edition/patterson/978-0-12-820331-6).

[3] R. E. Bryant y D. R. O’Hallaron, *Computer Systems: A Programmer’s Perspective*, 3.ª ed. Pearson, 2016. [En línea]. Disponible en el [sitio de los autores](https://csapp.cs.cmu.edu/3e/about.html).

[4] J. von Neumann, «First draft of a report on the EDVAC», *IEEE Annals of the History of Computing*, vol. 15, n.º 4, pp. 27–75, 1993, reimpresión del informe de 1945, doi: [10.1109/85.238389](https://doi.org/10.1109/85.238389).

[5] RISC-V International, *The RISC-V Instruction Set Manual, Volume I: Unprivileged Architecture*, versión documental 20240411, 2024. [En línea]. Disponible en la [biblioteca de especificaciones](https://docs.riscv.org/reference/isa/v20240411/unpriv/colophon.html).

[6] World Wide Web Consortium, «Animation», en *Scalable Vector Graphics (SVG) 1.1 (Second Edition)*, recomendación W3C, 16 ago. 2011. [En línea]. Disponible en la [especificación SVG](https://www.w3.org/TR/SVG11/animate.html#AnimateMotionElement).

[7] React, «State as a Snapshot», documentación de React. [En línea]. Disponible en el [sitio oficial](https://react.dev/learn/state-as-a-snapshot). [Accedido: 20 nov. 2026].
