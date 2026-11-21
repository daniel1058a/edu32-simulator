# EDU-32 · Simulador visual de CPU

EDU-32 es un simulador educativo de una CPU entera de 32 bits con una ISA propia inspirada en RISC. Permite relacionar el código ensamblador con el lenguaje máquina, seguir el ciclo de instrucción y observar cómo cambian los registros, las banderas y la memoria.

## ISA y microarquitectura

- 36 instrucciones de longitud fija en formatos R, I y J, con operaciones enteras, accesos de palabra, pila y saltos que consultan las banderas.
- 16 registros generales, incluido R0 constante, y registros especiales PC, SP, IR, MAR y MDR, además de las banderas Z, N, C y V.
- RAM unificada de 64 KiB, direccionada por byte, con palabras alineadas a cuatro bytes y orden *little-endian*.
- Ciclo FETCH → DECODE → EXECUTE → WRITEBACK. La ALU y los multiplexores se muestran en el datapath. Los eventos de cada micropaso informan las transferencias de datos, direcciones y control.

## Funcionalidades

- Editor con ensamblador de dos pasadas, etiquetas, pseudoinstrucciones y diagnósticos por línea.
- Ejecución continua con pausa, reinicio, avance por instrucción o micropaso y ajuste de velocidad.
- Diagrama SVG con rutas activas y animación, memoria paginada e inspectores de decodificación, ALU y registros.
- Factorial de 5 precargado. El modo de acumulador de 16 bits permanece disponible mediante `?modo=acumulador`.

## Capturas

**Búsqueda de una palabra.** En F2 se destacan las rutas de dirección, lectura y datos entre la CPU y la memoria.

![Diagrama de EDU-32 durante el micropaso F2](docs/capturas/datapath-fetch.png)

**Factorial completado.** El banco de registros muestra R2 = 120 tras 25 instrucciones.

![Resultado de la ejecución del factorial de cinco](docs/capturas/factorial-resultado.png)

## Arranque

Usa Node.js 20.19+ de la serie 20 o Node.js 22.12+ y npm.

```sh
npm ci
npm run dev
```

Abre la URL que imprime Vite. El factorial de 5 está cargado al iniciar.

Para generar una compilación de producción ejecuta `npm run build`. Puedes examinar el resultado localmente con `npm run preview`.

## Demostración del factorial

1. Pulsa **Micropaso** cuatro veces para recorrer la lectura de la primera instrucción y ver cómo el PC avanza de `0x0000` a `0x0004`.
2. Pulsa **Instrucción** para completar la instrucción en curso. Abre el decodificador, la ALU o el banco de registros desde el esquema para ver sus valores.
3. Selecciona **8×** y pulsa **Ejecutar**. Al finalizar, el banco del diagrama muestra **R2 = 120** (`0x00000078`). El salto del bucle regresa a `0x0008` y el último salto va a `0x001C` para ejecutar HALT.

## Tecnologías

React 18 para la interfaz, TypeScript estricto para el motor y los componentes, Vite para desarrollo y compilación, SVG y CSS para la visualización, Tailwind CSS en la configuración de estilos y Vitest para las pruebas.

## Documentación y pruebas

- [Informe técnico y académico del MVP en Markdown](docs/MVP.md)
- [Informe académico en Word](docs/EDU32_Documentacion_MVP.docx)
- [ISA y programa de referencia](docs/ISA.md)
- [Microarquitectura y contrato de eventos](docs/MICROARCHITECTURE.md)
- [Controles, buses e inspectores](docs/VISUALIZATION.md)
- [Contexto del proyecto y decisiones de desarrollo](PROJECT_CONTEXT.md)
- [Roadmap posterior al MVP](docs/ROADMAP.md)

```sh
npm run typecheck
npm test
npm run build
```
