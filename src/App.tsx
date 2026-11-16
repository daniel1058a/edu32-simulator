/**
 * Andamiaje provisional: solo comprueba que el proyecto arranca.
 * TODO(pregunta): el nombre del simulador no aparece en AGENTS.md.
 */
export default function App() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-gray-500 px-6 py-16 text-gray-100">
      <section className="w-full max-w-2xl rounded-xl bg-gray-200 p-8 text-gray-800">
        <h1 className="text-3xl font-bold">Simulador de CPU</h1>
        <p className="mt-3 leading-relaxed">
          Andamiaje del proyecto listo: React 18, TypeScript, Vite, Tailwind CSS y
          Vitest. El núcleo (<code>src/core/</code>) y los paneles todavía no están
          implementados.
        </p>
      </section>
    </main>
  );
}
