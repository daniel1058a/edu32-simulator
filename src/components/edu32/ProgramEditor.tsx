import { useRef } from 'react';
import suma from '../../examples/edu32-suma.asm?raw';
import factorial from '../../examples/edu32-factorial.asm?raw';
import type { AssemblerError } from '../../core/edu32/assembler';
import { INSTRUCTION_BY_MNEMONIC, PSEUDO_BY_MNEMONIC } from '../../core/edu32/isa';

function highlight(line: string) {
  return line.split(/(;.*$|[A-Za-z_]\w*:|\b[Rr](?:1[0-5]|[0-9])\b|-?\b(?:0[xX][\da-fA-F]+|0[bB][01]+|\d+)\b|\.?[A-Za-z_]\w*)/g).map((token, index) => {
    if (!token) return null;
    const mnemonic = token.toUpperCase();
    const color = token.startsWith(';') ? 'comment'
      : token.endsWith(':') ? 'label'
      : token.startsWith('.') ? 'directive'
      : INSTRUCTION_BY_MNEMONIC.has(mnemonic) || PSEUDO_BY_MNEMONIC.has(mnemonic) ? 'mnemonic'
      : /^R(?:1[0-5]|[0-9])$/.test(mnemonic) ? 'register'
      : /^-?\d/.test(token) ? 'number'
      : undefined;
    return <span key={index} className={color ? `code-${color}` : undefined}>{token}</span>;
  });
}

export default function ProgramEditor({
  source, activeLine, errors, dirty, onChange, onAssemble, onExample,
}: {
  source: string;
  activeLine: number | undefined;
  errors: AssemblerError[];
  dirty: boolean;
  onChange: (source: string) => void;
  onAssemble: () => void;
  onExample: (source: string) => void;
}) {
  const gutter = useRef<HTMLDivElement>(null);
  const preview = useRef<HTMLDivElement>(null);
  const lines = source.split(/\r?\n/);

  return (
    <section className="work-panel editor-panel" aria-labelledby="editor-title">
      <header className="panel-heading">
        <h2 id="editor-title">Programa</h2>
        <div className="example-buttons">
          <button className="button small-button" type="button" onClick={() => onExample(suma)}>Suma</button>
          <button className="button small-button" type="button" onClick={() => onExample(factorial)}>Factorial</button>
        </div>
      </header>
      <div className="editor-frame">
        <div aria-hidden="true" className="editor-gutter" ref={gutter}>
          {lines.map((_, i) => <div key={i} className={activeLine === i + 1 ? 'line-active' : ''}>{i + 1}</div>)}
        </div>
        <div className="editor-code">
          <div aria-hidden="true" className="editor-preview" ref={preview}>
            {lines.map((line, i) => (
              <div key={i} className={activeLine === i + 1 ? 'line-active' : ''}>{highlight(line) ?? ' '}</div>
            ))}
          </div>
          <textarea
            aria-label="Código ensamblador"
            spellCheck={false}
            autoCapitalize="off"
            autoComplete="off"
            wrap="off"
            value={source}
            onChange={(event) => onChange(event.currentTarget.value)}
            onScroll={(event) => {
              const { scrollTop, scrollLeft } = event.currentTarget;
              if (gutter.current) gutter.current.scrollTop = scrollTop;
              if (preview.current) {
                preview.current.scrollTop = scrollTop;
                preview.current.scrollLeft = scrollLeft;
              }
            }}
          />
        </div>
      </div>
      {errors.length > 0 && (
        <ul className="editor-errors" role="alert">
          {errors.map(({ line, message }, index) => <li key={index}>Línea {line} · {message}</li>)}
        </ul>
      )}
      <div className="panel-footer">
        <span className={`editor-status ${dirty ? 'dirty' : ''}`}>{dirty ? 'Cambios sin ensamblar' : 'Programa cargado'}</span>
        <button className="button assemble-button" type="button" onClick={onAssemble}>Ensamblar</button>
      </div>
    </section>
  );
}
