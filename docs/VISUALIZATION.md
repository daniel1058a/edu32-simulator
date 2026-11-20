# Visualización de EDU-32

La pantalla combina un esquema SVG interactivo con un editor de ensamblador y una ventana paginada de memoria. El esquema dibuja componentes con sus valores actuales y utiliza tramos ortogonales para conectar sus puertos.

| Color | Tipo de señal | Ejemplo |
|---|---|---|
| Turquesa | Datos | RAM → MDR → IR |
| Ámbar | Direcciones | PC → MUX → MAR → RAM |
| Violeta | Control | Decodificador → unidad de control → ALU |

En cada reloj, la interfaz resalta las rutas presentes en `MicroTrace.transfers`. Un punto recorre cada ruta en la dirección de la transferencia. La banda inferior describe el micropaso y la dirección de la instrucción en curso. El PC del diagrama refleja la próxima dirección de ejecución. Si el sistema tiene activada la preferencia de movimiento reducido, el diagrama conserva el resaltado estático.

## Controles

- **Ejecutar** avanza reloj a reloj. **Pausar** conserva el estado actual.
- **Instrucción** recorre los micropasos restantes de la instrucción en curso y se detiene cuando termina. **Micropaso** ejecuta un solo reloj.
- **Velocidad** ajusta el intervalo entre relojes y la duración de la animación. **Reiniciar** restaura el último programa ensamblado.
- **Ensamblar** carga el texto actual y señala los errores por línea. **Factorial de 5** recupera el ejemplo de referencia.
- **Seguir MAR** mantiene visible la página de la dirección activa. Se puede desactivar al navegar por código, datos, pila o una dirección.

## Inspectores

Se abren haciendo clic sobre el componente o enfocándolo y pulsando Intro. La simulación se pausa al abrirlos.

- **Decodificador** muestra los 32 bits de IR separados en campos R, I o J. Se indica el rango de bits y el valor interpretado de cada campo.
- **ALU** muestra la operación, ambos operandos, el resultado y las banderas de salida del cálculo.
- **Banco de registros** muestra R0–R15 y las lecturas y escrituras de la instrucción en curso. Los valores se muestran en hexadecimal y en decimal con signo.

El MVP muestra el reloj actual y los detalles de la instrucción en curso. El historial navegable de todas las instrucciones y la exportación de trazas quedan pendientes.
