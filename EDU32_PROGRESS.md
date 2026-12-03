# Progreso de EDU-32

Actualizado el 2 de diciembre de 2026. La línea base es `v0.1.0-mvp` (`a8bd409`). Las ramas locales `main` y `develop` apuntaban a ese commit al iniciar la revisión. `develop` es la base para futuras implementaciones.

## Estado de las fases

| Alcance | Estado |
| --- | --- |
| MVP, fases 1 a 10 del historial | Publicado como `v0.1.0-mvp`. Incluye CPU, ensamblador, editor, datapath e inspectores de EDU-32. El modo de acumulador de 16 bits sigue disponible en `?modo=acumulador`. |
| F0 · Auditoría técnica | Completada. El [informe F0](EDU32_AUDIT.md) documenta el motor, el inventario, las trazas, la animación y las dependencias de las fases siguientes. |
| F1 · Infraestructura jerárquica | Completada en `develop` según el alcance revisado. [Entrega y verificación de F1](docs/F1.md). |
| F1.5 · Animaciones y flujo de datos | Completada en `develop`. [Comportamiento y verificación](docs/F1.5.md). |
| F2 · ALU y banderas | Completada en `develop`. [Modelo, validación y uso](docs/F2.md). |
| F3 · Registros y almacenamiento | Pendiente de aprobación. |
| Inspectores internos, ejemplos, lógica digital e historial de ejecución | Propuestas del [roadmap](docs/ROADMAP.md) pendientes de alcance y aprobación. |
| Caché, pipeline y múltiples núcleos | Propuestas históricas del roadmap excluidas por las directrices vigentes, junto con FPU y simulación de transistores. |

## Decisiones y archivos modificados

- [AGENTS.md](AGENTS.md) incorpora las directrices permanentes y el protocolo de aprobación entre fases.
- `EDU32_PROGRESS.md` registra la línea base, las comprobaciones y las decisiones para las fases posteriores al MVP. La revisión fue documental y preservó el cambio local previo en `docs/EDU32_Documentacion_MVP.docx`.
- La [ISA](docs/ISA.md) y la [microarquitectura](docs/MICROARCHITECTURE.md) siguen siendo la referencia. La interfaz representa la ejecución con el estado y las trazas `MicroTrace` del motor.
- Las futuras vistas de lógica digital deberán evaluar sus circuitos y contrastar los resultados con el motor de CPU. El tiempo simulado se mantendrá separado de la duración de las animaciones. El estado de laboratorio será independiente del estado de ejecución y su navegación conservará la jerarquía del simulador.

## Verificación de la línea base

| Comprobación | Resultado |
| --- | --- |
| `npm run typecheck` | Correcto. |
| `npm test` | 235 pruebas aprobadas en 14 archivos. |
| `npm run build` | Compilación correcta. Vite informó tiempo de ejecución elevado en sus complementos. |
| Ejecución directa del factorial precargado | `HALTED` tras 25 instrucciones, con R2 = 120 (`0x00000078`) y PC = `0x0020`. |

## Comprobaciones manuales de referencia

- Arrancar con `npm run dev` y pulsar **Micropaso** cuatro veces. Verificar la carga de MAR, la lectura de RAM a MDR, el paso de MDR a IR y el avance del PC a `0x0004`.
- Durante una multiplicación, abrir los inspectores de decodificación, ALU y registros. Contrastar los operandos y el resultado con las transferencias y la escritura mostradas en el datapath.
- Terminar el factorial y comprobar R2 = 120 y PC = `0x0020`.
- Abrir `?modo=acumulador` y comprobar que el simulador histórico permite ejecutar su programa por pasos.

## Limitaciones y pendientes

F3 requiere aprobación antes de comenzar. El historial reversible corresponde a F7.

## Cierre de F0

- Se creó [EDU32_AUDIT.md](EDU32_AUDIT.md) y se actualizó este registro. La auditoría se limitó a documentación, lectura de código y verificación. Se preservaron los cambios locales previos.
- Se repitieron `npm run typecheck`, `npm test` y `npm run build` correctamente. Vitest aprobó 235 pruebas en 14 archivos. Se verificaron las trazas de ADD, la repetición idéntica de los 200 micropasos del factorial y una escritura a la zona de código seguida de la ejecución de la palabra escrita.
- La traza por micropaso es el punto de integración recomendado. La navegación actual llega a un diálogo de componente. Quedan pendientes la evaluación digital, el laboratorio aislado y el historial reversible.
- La auditoría de animaciones se hizo por inspección estática. El informe incluye una lista de comprobaciones manuales para verificar la fluidez y la cancelación en navegador.

## Cierre de F1

- La navegación ya permite pasar del datapath al componente, al circuito y a la puerta o elemento de almacenamiento. Los inspectores existentes conservan su contenido. La pausa al explorar es configurable y la CPU pertenece a la misma sesión desde cualquier vista.
- `MicroTrace` conserva las transferencias existentes y añade capturas de antes y después, identificadores por sesión y micropaso y señales tipadas. No copia la RAM. El evaluador digital prepara etapas deterministas y actualiza los flip-flops simultáneamente en flanco ascendente.
- La ejecución compara el bit 0 de `ADD` y `ADDI` con un sumador completo evaluado por puertas. El laboratorio funciona con entradas y almacenamiento independientes.
- TypeScript y la compilación de Vite pasaron. Vitest aprobó 259 pruebas, incluidas las 235 originales. En el navegador se comprobaron teclado, pausa, exploración en tiempo real, laboratorio y el resultado del factorial con 25 instrucciones, 200 micropasos y R2 = 120. El [informe de F1](docs/F1.md) detalla archivos, contratos, límites y comprobaciones manuales.

## Cierre de F1.5

- El datapath y los circuitos DFF y sumador comparten una capa SVG de iluminación progresiva. El control de velocidad modifica la presentación y las transferencias de un micropaso comparten un lote.
- El modo automático espera a que termine el lote. Pausar conserva el micropaso y deja llegar las transferencias activas. Reiniciar o cargar un programa cancela el lote anterior. El reloj se anima en el laboratorio a partir de su nivel evaluado.
- Pasaron el chequeo de tipos, la compilación y 262 pruebas en 17 archivos. El factorial se verificó en el navegador con R2 = 120, 25 instrucciones y 200 micropasos. [Comprobaciones manuales y límites](docs/F1.5.md).

## Cierre de F2

- El modelo digital cubre las 23 instrucciones de EDU-32 que seleccionan una operación de ALU. Presenta la propagación de acarreo, las operaciones lógicas, los desplazamientos, el producto, la división y la selección de resultado.
- La vista abre cualquier bit, muestra las puertas y compara resultado y banderas con E1 y con W1 cuando está disponible. El laboratorio usa operandos y banderas independientes de la ejecución.
- TypeScript, la compilación y 291 pruebas en 18 archivos pasaron. Se añadieron 29 casos de validación, con entradas límite y seudoaleatorias reproducibles contrastadas con el motor. [Verificación y comprobaciones manuales](docs/F2.md).
