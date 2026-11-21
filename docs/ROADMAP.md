# Roadmap de EDU-32

Propuestas posteriores a `v0.1.0-mvp`. Cada etapa conserva el factorial de referencia y separa las decisiones de arquitectura del trabajo de visualización.

| Etapa | Implementación propuesta | Criterio de aceptación |
|---|---|---|
| 1 | **Inspectores internos animados.** Ampliar los inspectores actuales para mostrar entradas, selectores, valores latched y escrituras efectivas. | Seguir una selección de MUX y una operación de ALU a partir de la misma traza del motor. |
| 2 | **Más programas de ejemplo.** Incorporar suma de arreglo, llamadas anidadas y demostraciones de banderas y fallos. | Cada ejemplo se puede cargar desde la interfaz y tiene un estado final o un diagnóstico verificable. |
| 3 | **Visualización de lógica digital.** Añadir diagramas de compuertas, sumadores y multiplexores con señales por bit. | Una operación de referencia muestra entradas, salidas y propagación con una abstracción de tiempo documentada. |
| 4 | **Historial y retroceso.** Diseñar instantáneas o deltas para restaurar registros, memoria, banderas y efectos pendientes. | Retroceder y volver a avanzar reproduce el estado y las transferencias, incluso después de un almacenamiento en RAM. |
| 5 | **Jerarquía de caché.** Introducir niveles, líneas, aciertos, fallos y una política de escritura explícita. | Una secuencia de accesos produce aciertos y fallos reproducibles y conserva el resultado arquitectónico. |
| 6 | **Pipeline.** Modelar instrucciones simultáneas y riesgos de datos, estructura y control. | Comparar la ejecución con el modelo multiciclo verifica los mismos resultados y permite observar esperas y descartes. |
| 7 | **Múltiples núcleos e hilos.** Incorporar contextos separados y definir arbitraje de memoria, sincronización y coherencia. | Ejecutar casos pequeños de concurrencia con trazas por contexto y resultados reproducibles bajo el modelo acordado. |

Las etapas 5 a 7 requieren definir un modelo de tiempo y los contratos de memoria antes de implementar la simulación visual.
