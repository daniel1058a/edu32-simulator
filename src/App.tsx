export default function App() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-950 px-6 py-16 text-slate-100">
      <section className="w-full max-w-2xl">
        <p className="mb-3 font-mono text-xs uppercase tracking-[0.35em] text-cyan-400">
          Simulador educativo
        </p>
        <h1 className="text-5xl font-bold tracking-tight sm:text-6xl">
          EDU-32
        </h1>
        <p className="mt-4 max-w-xl text-lg leading-relaxed text-slate-400">
          Fundación del simulador: ISA, ensamblador de dos pasadas y pruebas.
          La CPU y los paneles interactivos llegarán en la siguiente etapa.
        </p>
        <div className="mt-8 flex flex-wrap gap-2 font-mono text-xs text-slate-400">
          <span className="rounded border border-slate-700 px-3 py-1">32 bits</span>
          <span className="rounded border border-slate-700 px-3 py-1">64 KB</span>
          <span className="rounded border border-slate-700 px-3 py-1">R0–R15</span>
          <span className="rounded border border-slate-700 px-3 py-1">R / I / J</span>
        </div>
      </section>
    </main>
  );
}
