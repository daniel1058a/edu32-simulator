# AGENTS.md — Simulador EDU-32

Lee este archivo y [PROJECT_CONTEXT.md](PROJECT_CONTEXT.md) antes de cambiar el proyecto. El modo principal es EDU-32 de 32 bits. El modo histórico de acumulador de 16 bits se abre con `?modo=acumulador`.

## Reglas del repositorio

1. `src/components/datapath/` está congelado. Mantén el contrato `DatapathState` del modo de 16 bits y su adaptador fuera de esa carpeta. Pide autorización si un cambio requiere tocar el directorio congelado.
2. `src/core/` es TypeScript puro y determinista, sin React, DOM, reloj de pared ni aleatoriedad. La interfaz anima y muestra estado y trazas del motor.
3. La ISA de 32 bits se define en `src/core/edu32/isa.ts` y [docs/ISA.md](docs/ISA.md). Reutiliza los formatos, opcodes y reglas de operandos de la tabla existente. Conserva las diferencias con la ISA de 16 bits.
4. Cada cambio en el núcleo requiere pruebas Vitest. Cuando haya cambios de visualización, comprueba los micropasos y los inspectores en el navegador. El factorial termina tras 25 instrucciones con R2 = 120.
5. Mantén React 18, TypeScript estricto, Vite, Tailwind CSS y Vitest. Solicita aprobación antes de añadir dependencias. Usa español en la interfaz, los diagnósticos y la documentación.
6. Conserva las funcionalidades ocultas. El motor de fundamentos digitales y el modo de acumulador de 16 bits forman parte del proyecto aunque no estén enlazados desde la navegación principal. No los elimines sin autorización explícita.
7. Limita el alcance a la tarea solicitada. Ante una ambigüedad de arquitectura, consulta al usuario o deja un `TODO(pregunta)` localizado.

## Documentación

- [README.md](README.md) es el punto de entrada para usuarios y para la exposición.
- [PROJECT_CONTEXT.md](PROJECT_CONTEXT.md) reúne el contexto técnico vigente.
- [docs/ISA.md](docs/ISA.md), [docs/MICROARCHITECTURE.md](docs/MICROARCHITECTURE.md) y [docs/VISUALIZATION.md](docs/VISUALIZATION.md) son la referencia técnica.
- Mantén la documentación alineada con la implementación actual. No añadas informes de fases ni registros históricos.

## Verificación y ramas

Ejecuta `npm run typecheck`, `npm test` y `npm run build` antes de cerrar cambios. Resume los resultados y usa commits descriptivos.

Usa `develop` como base para nuevas implementaciones y `main` para versiones estables. Comprueba origin antes de publicar. Las actualizaciones del remoto deben preservar el historial y las etiquetas existentes. No reescribas el historial ni uses force push.
