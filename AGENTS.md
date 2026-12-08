# AGENTS.md — Simulador EDU-32

Lee este archivo y [PROJECT_CONTEXT.md](PROJECT_CONTEXT.md) antes de cambiar el proyecto. El modo principal es EDU-32 de 32 bits. El modo histórico de acumulador de 16 bits se abre con `?modo=acumulador`.

## Reglas del repositorio

1. `src/components/datapath/` está congelado. Mantén el contrato `DatapathState` del modo de 16 bits y su adaptador fuera de esa carpeta. Pide autorización si un cambio requiere tocar el directorio congelado.
2. `src/core/` es TypeScript puro y determinista, sin React, DOM, reloj de pared ni aleatoriedad. La interfaz anima y muestra estado y trazas del motor.
3. La ISA de 32 bits se define en `src/core/edu32/isa.ts` y [docs/ISA.md](docs/ISA.md). Reutiliza los formatos, opcodes y reglas de operandos de la tabla existente. Conserva las diferencias con la ISA de 16 bits.
4. Cada cambio en el núcleo requiere pruebas Vitest. Cuando haya cambios de visualización, comprueba los micropasos y los inspectores en el navegador. El factorial termina tras 25 instrucciones con R2 = 120.
5. Mantén React 18, TypeScript estricto, Vite, Tailwind CSS y Vitest. Solicita aprobación antes de añadir dependencias. Usa español en la interfaz, los diagnósticos y la documentación.
6. Limita el alcance a la fase solicitada. Ante una ambigüedad de arquitectura, consulta al usuario o deja un `TODO(pregunta)` localizado.

## Desarrollo posterior al MVP

- El objetivo es explorar el funcionamiento de la CPU desde el nivel arquitectónico hasta las puertas lógicas y los flip-flops. Conserva la ISA, la arquitectura, las funcionalidades y el trabajo existente. Evita refactorizaciones innecesarias y reutiliza componentes.
- Separa el motor de CPU, la evaluación de circuitos, las animaciones y la interfaz. Usa datos reales del motor para representar la ejecución. Evalúa los circuitos digitales y verifica sus resultados contra el motor de CPU. Distingue el tiempo simulado de la duración de las animaciones.
- Aísla por completo el modo laboratorio del estado de ejecución de la CPU y conserva una navegación jerárquica consistente.
- Quedan fuera del alcance el pipeline, la caché, la FPU, el multinúcleo y la simulación de transistores.
- En cada fase, revisa el repositorio y las dependencias de la fase, implementa el alcance autorizado, ejecuta las pruebas existentes y añade las necesarias. Verifica la compilación y documenta los archivos modificados, las decisiones técnicas, las comprobaciones manuales, los errores, las limitaciones y los pendientes. Actualiza [EDU32_PROGRESS.md](EDU32_PROGRESS.md) y espera la aprobación antes de iniciar otra fase.

## Verificación y ramas

Ejecuta `npm run typecheck`, `npm test` y `npm run build` antes de cerrar cambios. Resume los resultados y usa commits descriptivos con el prefijo `fase-N:` para las fases del proyecto.

Usa `develop` como base para nuevas implementaciones y `main` para versiones estables. Comprueba origin antes de publicar. Las actualizaciones del remoto deben preservar el historial y las etiquetas existentes.
