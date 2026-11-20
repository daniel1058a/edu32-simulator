# EDU-32 · Simulador visual de CPU

Simulador educativo de una CPU entera de 32 bits, con 16 registros, RAM de 64 KiB y ejecución multiciclo. El diagrama SVG anima las transferencias de datos, direcciones y señales de control que emite el motor.

## Arranque

Usa Node.js 20.19+ de la serie 20 o Node.js 22.12+ y npm.

```sh
npm ci
npm run dev
```

Abre la URL que imprime Vite. El factorial de 5 está cargado al iniciar.

## Demostración del factorial

1. Pulsa **Micropaso** cuatro veces para recorrer la lectura de la primera instrucción y ver cómo el PC avanza de `0x0000` a `0x0004`.
2. Pulsa **Instrucción** para completar la instrucción en curso. Abre el decodificador, la ALU o el banco de registros desde el esquema para ver sus valores.
3. Selecciona **8×** y pulsa **Ejecutar**. Al finalizar, el banco del diagrama muestra **R2 = 120** (`0x00000078`). El salto del bucle regresa a `0x0008` y el último salto va a `0x001C` para ejecutar HALT.

El simulador de acumulador de 16 bits anterior sigue disponible con `?modo=acumulador` en la URL.

## Alcance

| Implementado | Pendiente |
|---|---|
| ISA entera EDU-32 y ensamblador de dos pasadas | FPU, interrupciones y E/S |
| RAM unificada, pila y ciclo FETCH–DECODE–EXECUTE–WRITEBACK | Caché, pipeline y varios núcleos |
| Editor, memoria paginada, ejecución por instrucción o micropaso e inspectores | Historial navegable y exportación de trazas |

## Documentación y pruebas

- [Informe técnico y académico del MVP en Markdown](docs/MVP.md)
- [Informe académico en Word](docs/EDU32_Documentacion_MVP.docx)
- [ISA y programa de referencia](docs/ISA.md)
- [Microarquitectura y contrato de eventos](docs/MICROARCHITECTURE.md)
- [Controles, buses e inspectores](docs/VISUALIZATION.md)

```sh
npm run typecheck
npm test
npm run build
```
