# Microarquitectura de EDU-32

El motor de 32 bits vive en `src/core/edu32/`. Es TypeScript puro y determinista. El ensamblador produce palabras de código y bytes de datos. `CPU.load(program)` copia ambos segmentos a una RAM de 64 KiB. `reset()` restaura esa imagen y los valores iniciales de los registros.

La CPU tiene 16 registros de propósito general. R0 lee cero e ignora escrituras. PC, IR, MAR, MDR, SP y las banderas Z, N, C y V son visibles en la interfaz. La memoria unificada usa direcciones en bytes y palabras de cuatro bytes en orden little-endian. Los accesos desalineados o fuera del rango producen un fallo con el PC de la instrucción culpable.

## Secuencia de ejecución

| Fase | Reloj | Operación |
|---|---|---|
| FETCH | F1 | PC pasa al MUX de direcciones y se copia en MAR. |
| FETCH | F2 | RAM lee la palabra en MAR y la guarda en MDR. |
| FETCH | F3 | MDR copia la palabra en IR. |
| FETCH | F4 | PC recibe la dirección secuencial PC + 4. |
| DECODE | D1 | Se interpretan los campos de IR y se generan señales de control. |
| DECODE | D2 | Se leen los registros utilizados. El MUX B selecciona el registro o inmediato que entra en la ALU. |
| EXECUTE | E1 | La ALU calcula un resultado o una dirección efectiva. Para saltos se evalúa la condición y se prepara el próximo PC. |
| EXECUTE | E2/E3 | Una lectura carga MDR en E2. Una escritura carga primero MDR en E2 y actualiza RAM en E3. |
| WRITEBACK | W1 | Se confirman las escrituras a registros, banderas y PC que correspondan. HALT finaliza la ejecución aquí. |

Las operaciones que acceden a la pila usan SP como fuente de la dirección de MAR. CALL guarda el PC secuencial y RET lee el destino desde MDR. CMP y CMPI actualizan banderas sin escribir en el banco. Un salto que no se toma conserva el PC secuencial.

## API del motor

- `stepMicro()` ejecuta un reloj y devuelve un `MicroTrace` con fase, dirección de la instrucción, operación y transferencias. Adjunta los campos decodificados, las lecturas, la salida de la ALU, el acceso a RAM o las escrituras cuando ocurren.
- `step()` agrupa los relojes restantes de la fase. `stepInstruction()` agrupa las fases restantes de la instrucción y `run()` ejecuta hasta HALT, fallo o el límite de instrucciones.
- Cada transferencia tiene una ruta con origen y destino y un valor. El diagrama declara la geometría SVG de cada ruta y usa los datos del motor para encenderla. Los registros y RAM se leen del mismo estado que originó el evento.

## Alcance

Implementado en el MVP: ISA entera, ensamblador, RAM, pila, ciclo multiciclo y trazas de ejecución. Pendientes del proyecto EDU-32: caché, pipeline, varios núcleos, punto flotante, interrupciones y E/S.
