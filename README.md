# EDU-32 · Simulador educativo de CPU

EDU-32 es un simulador educativo de un procesador de 32 bits. Permite comprender cómo se ejecutan las instrucciones relacionando el código ensamblador con su codificación binaria, las transferencias de datos y las señales de control de cada componente.

## Acceso directo

GitHub Pages: **https://daniel1058a.github.io/edu32-simulator/**

El simulador funciona completamente en el navegador y no necesita un servidor backend.

## Descarga y ejecución local

### 1. Requisitos previos

- Windows 10 u 11.
- Node.js **20.19 o superior de la serie 20**, o **22.12 o superior**. Incluye `npm`.
- Un navegador actualizado.

Comprueba la instalación en PowerShell:

```powershell
node -v
npm -v
```

### 2. Descargar el proyecto

1. Abre el repositorio: https://github.com/daniel1058a/edu32-simulator
2. Pulsa **Code** y elige **Download ZIP**.
3. Descomprime el archivo en una carpeta, por ejemplo `Documentos\edu32-simulator`.

### 3. Abrir una terminal en la carpeta

Abre la carpeta descomprimida en el Explorador de Windows. Haz clic en la barra de direcciones, escribe `powershell` y pulsa **Enter**. La terminal debe abrirse dentro de la carpeta que contiene `package.json`.

### 4. Instalar dependencias e iniciar el simulador

```powershell
npm ci
npm run dev
```

Abre en el navegador la dirección que muestra Vite:

**http://localhost:5173/**

### 5. Detener el simulador

Vuelve a la terminal y pulsa **Ctrl + C**. Si PowerShell pregunta si deseas finalizar el trabajo, responde `S` y pulsa **Enter**.

### Alternativa con Git

Si tienes Git instalado:

```powershell
git clone https://github.com/daniel1058a/edu32-simulator.git
cd edu32-simulator
npm ci
npm run dev
```

## Guía rápida para la exposición

El ejemplo de suma se carga al iniciar:

```asm
.text
    LI R1, 5
    LI R2, 3
    ADD R3, R1, R2
    HALT
```

Si modificas el editor, pulsa **Ensamblar** para cargar el programa en RAM. Al abrir el simulador, la CPU está al inicio del programa; **Reiniciar** vuelve a ese estado inicial.

1. Pulsa **Instrucción** dos veces y espera a que termine cada animación. Se ejecutan `LI R1, 5` y `LI R2, 3`.
2. Comprueba el estado anterior a la suma: **PC = 0x0008**, **R1 = 5**, **R2 = 3**, **R3 = 0**.
3. Pulsa **Micropaso** ocho veces para recorrer `F1`, `F2`, `F3`, `F4`, `D1`, `D2`, `E1` y `W1`.
4. Observa la codificación `0x08C48000`, las transferencias activas y los cambios de estado en el panel inferior.
5. Al terminar `W1`, el resultado esperado es **R3 = 8**.

### Distribución de la exposición

| Integrante | Parte | Micropasos |
|---|---|---|
| 1 | Ensamblado, codificación y carga en memoria | Preparación |
| 2 | Fetch | F1–F4 |
| 3 | Decode | D1–D2 |
| 4 | Execute | E1 |
| 5 | Write Back y finalización | W1 y HALT |

### Controles disponibles

- **Ejecutar / Pausar:** ejecución continua o pausada.
- **Instrucción:** avanza hasta completar la instrucción actual.
- **Micropaso:** avanza una microoperación.
- **Anterior:** retrocede un micropaso y restaura registros, memoria, banderas y estado interno.
- **Reiniciar:** vuelve al estado inicial del programa cargado.
- **Velocidad de animación:** selecciona `0.125×`, `0.25×`, `0.5×` o `1×`.
- **Mostrar valores en las conexiones:** añade hex y binario sobre las rutas activas.
- **Pausar al explorar:** detiene la ejecución al abrir un componente.
- **Inspección:** pulsa PC, RAM, IR, unidad de control, banco de registros o ALU para ver su detalle funcional. Pulsa **Escape** o **Datapath** para volver.

El botón **Factorial** conserva el ejemplo histórico: al ejecutarlo completo, R2 termina en **120** después de 25 instrucciones.

## Tecnologías

React 18, TypeScript estricto, Vite, SVG y CSS, Tailwind CSS y Vitest.

## Verificación

```powershell
npm run typecheck
npm test
npm run build
```

## Documentación

- [ISA y programa de referencia](docs/ISA.md)
- [Microarquitectura y contrato de eventos](docs/MICROARCHITECTURE.md)
- [Controles, buses e inspectores](docs/VISUALIZATION.md)
- [Documento académico del MVP](docs/EDU32_Documentacion_MVP.docx)
