import { useEffect, useId, useRef, useState } from 'react';
import type { SignalKind } from '../../core/edu32/traceSignals';
import { advanceFlow, flowDuration, measureFlow } from './flowTiming';

export interface FlowSettings {
  readonly speed: number;
  readonly showValues: boolean;
  readonly reducedMotion: boolean;
}

export interface FlowRoute {
  readonly id: string;
  readonly path: string;
  readonly kind: SignalKind;
  readonly value?: string;
  readonly settled?: boolean;
}

export function useReducedMotion() {
  const [reduced, setReduced] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReduced(media.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  return reduced;
}

/** Montar con la clave del micropaso o etapa. El lote posee un solo reloj visual. */
export default function FlowLayer({ routes, settings, onComplete }: {
  routes: readonly FlowRoute[];
  settings: FlowSettings;
  onComplete?: () => void;
}) {
  const marker = useId();
  const [paths] = useState(() => routes.map((route) => ({ ...route, ...measureFlow(route.path) })));
  const [progress, setProgress] = useState<number[]>(() => paths.map(({ settled }) => settled ? 1 : 0));
  const positions = useRef(progress);
  const { speed, reducedMotion, showValues } = settings;

  useEffect(() => {
    if (reducedMotion || positions.current.every((value) => value === 1)) {
      if (reducedMotion) positions.current = paths.map(() => 1);
      setProgress(positions.current);
      onComplete?.();
      return;
    }
    let request: number;
    let previous: number | undefined;
    const durations = paths.map(({ length }) => flowDuration(length, speed));
    function animate(now: number) {
      // Limita los saltos de presentación al volver de una pestaña inactiva.
      const delta = previous === undefined ? 0 : Math.min(now - previous, 40);
      previous = now;
      positions.current = positions.current.map((value, index) => advanceFlow(value, delta, durations[index]));
      setProgress(positions.current);
      if (positions.current.every((value) => value === 1)) onComplete?.();
      else request = window.requestAnimationFrame(animate);
    }
    request = window.requestAnimationFrame(animate);
    return () => window.cancelAnimationFrame(request);
  }, [onComplete, paths, reducedMotion, speed]);

  return (
    <g className="flow-layer" aria-hidden="true" pointerEvents="none">
      <defs>
        <marker id={marker} markerWidth="4" markerHeight="4" refX="3.5" refY="2" orient="auto">
          <path d="M0 0 L4 2 L0 4 Z" fill="context-stroke" />
        </marker>
      </defs>
      {paths.map(({ id, path, kind, value, midpoint, length }, index) => {
        const front = reducedMotion ? 1 : progress[index];
        const tail = Math.max(0, front - Math.min(0.34, 36 / Math.max(length, 1)));
        return (
          <g key={id} className={`bus-${kind}`} data-flow={id} data-progress={front}>
            {front > 0 && (
              <path d={path} pathLength={1} className="flow-lit"
                strokeDasharray={front < 1 ? `${front} 2` : undefined}
                markerEnd={front === 1 ? `url(#${marker})` : undefined} />
            )}
            {front > 0 && front < 1 && (
              <path d={path} pathLength={1} className="flow-front"
                strokeDasharray={`${front - tail} 2`} strokeDashoffset={-tail} />
            )}
            {showValues && value !== undefined && (front >= 0.5 || reducedMotion) && (
              <text x={midpoint.x} y={midpoint.y - 7} textAnchor="middle" className="flow-value">{value}</text>
            )}
          </g>
        );
      })}
    </g>
  );
}
