import { useMemo } from 'react';

export interface CodeEditorProps {
  source: string;
  onChange: (source: string) => void;
  errors: readonly string[];
}

export default function CodeEditor({ source, onChange, errors }: CodeEditorProps) {
  const lineNumbers = useMemo(() => {
    const count = Math.max(1, source.split('\n').length);
    return Array.from({ length: count }, (_, i) => i + 1).join('\n');
  }, [source]);

  return (
    <section className="flex h-full flex-col rounded-xl bg-gray-200 p-3 text-gray-900">
      <h2 className="mb-2 text-lg font-bold">Editor</h2>
      <div className="flex min-h-[240px] flex-1 overflow-hidden rounded border border-gray-400 bg-white font-mono text-sm">
        <pre className="m-0 select-none overflow-hidden border-r border-gray-300 bg-gray-100 px-2 py-2 text-right leading-6 text-gray-500">
          {lineNumbers}
        </pre>
        <textarea
          value={source}
          onChange={(e) => onChange(e.target.value)}
          spellCheck={false}
          className="h-full min-h-[240px] w-full resize-none p-2 leading-6 outline-none"
          placeholder="Escribe tu programa ensamblador aquí..."
          aria-label="Editor de código ensamblador"
        />
      </div>
      {errors.length > 0 ? (
        <ul className="mt-2 max-h-32 overflow-auto rounded border border-red-300 bg-red-50 p-2 text-sm text-red-800">
          {errors.map((err, i) => (
            <li key={`${i}-${err}`}>{err}</li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
