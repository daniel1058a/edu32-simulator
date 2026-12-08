# Visualización de EDU-32

La pantalla combina un esquema SVG interactivo con un editor de ensamblador, una ventana paginada de memoria y un panel de instrucción. El esquema dibuja seis componentes —PC, RAM, IR, unidad de control, banco de registros y ALU— con sus valores actuales y utiliza tramos ortogonales para conectar sus puertos. MAR, MDR, el decodificador, los multiplexores, el próximo PC y las banderas se representan dentro de esos componentes cuando participan en el micropaso.

| Color | Tipo de señal | Ejemplo |
|---|---|---|
| Turquesa | Datos | RAM → MDR → IR |
| Ámbar | Direcciones | PC → MAR → RAM |
| Violeta | Control | Decodificador → unidad de control → ALU |

En cada micropaso, la interfaz resalta las rutas presentes en `MicroTrace.transfers`. Un frente luminoso recorre cada ruta en la dirección de la transferencia y una flecha señala el destino. Las conexiones inactivas permanecen apagadas. El PC del diagrama refleja la próxima dirección de ejecución. Los valores sobre las conexiones son opcionales y se activan con **Mostrar valores en las conexiones**. Si el sistema tiene activada la preferencia de movimiento reducido, el diagrama conserva el resaltado estático.

## Panel de instrucción

El panel inferior muestra el código fuente, la instrucción efectiva, la dirección estable de F1 a W1, la palabra de máquina en hexadecimal y binario, y los campos R, I o J con su rango de bits e interpretación. También enumera la cronología de micropasos, las transferencias del último paso y los cambios de registros, PC, IR, MAR y MDR antes y después.

## Controles

- **Ejecutar** avanza micropaso a micropaso. **Pausar** conserva el estado actual.
- **Instrucción** recorre los micropasos restantes de la instrucción en curso y se detiene cuando termina. **Micropaso** ejecuta un solo reloj.
- **Anterior** retrocede un micropaso y restaura registros, memoria, banderas y estado interno.
- **Reiniciar** restaura el último programa ensamblado.
- **Velocidad de animación** selecciona `0.125×`, `0.25×`, `0.5×` o `1×`.
- **Mostrar valores en las conexiones** añade hexadecimal y binario sobre las rutas activas.
- **Pausar al explorar** detiene la ejecución al abrir un componente.
- **Ensamblar** carga el texto actual y señala los errores por línea. Los botones **Suma** y **Factorial** recuperan los ejemplos incluidos.

## Memoria

El panel de RAM muestra ocho palabras por página. La casilla **Seguir MAR** mantiene visible la página de la dirección activa; también se puede navegar por código, datos, pila o una dirección introducida por el usuario.

## Inspectores

Se abren haciendo clic sobre el componente o enfocándolo y pulsando Intro. La simulación se pausa al abrirlos si **Pausar al explorar** está activo. Escape o **Datapath** regresan a la vista principal conservando el estado.

- **PC**: dirección anterior, incremento de cuatro bytes y PC actual.
- **RAM**: MAR, la palabra accedida y MDR.
- **IR**: palabra recibida desde MDR, valor almacenado y salida hacia control. Incluye los 32 bits separados en campos R, I o J.
- **Unidad de control**: opcode, mnemónico, fase y señales activas.
- **Banco de registros**: R0–R15 con lecturas y escrituras de la instrucción en curso.
- **ALU**: operación, operandos, resultado y banderas de salida.

El datapath y los inspectores usan el estado y las trazas reales del motor. Las vistas de fundamentos digitales se conservan en el código, pero no forman parte de la navegación principal.
