interface Point { x: number; y: number }

/** Las rutas de ambos diagramas usan M, H y V absolutos, en unidades SVG. */
export function measureFlow(path: string) {
  const coordinates = Array.from(path.matchAll(/([MHV])\s*(-?[\d.]+)(?:\s+(-?[\d.]+))?/g));
  let point: Point = { x: 0, y: 0 };
  const segments = coordinates.flatMap(([, command, first, second]) => {
    const origin = point;
    point = command === 'M' ? { x: Number(first), y: Number(second) }
      : command === 'H' ? { x: Number(first), y: point.y }
      : { x: point.x, y: Number(first) };
    const length = Math.abs(point.x - origin.x) + Math.abs(point.y - origin.y);
    return command === 'M' || length === 0 ? [] : [{ origin, end: point, length }];
  });
  const length = segments.reduce((total, segment) => total + segment.length, 0);
  let remaining = length / 2;
  for (const { origin, end, length: size } of segments) {
    if (remaining <= size) {
      return { length, midpoint: {
        x: origin.x + (end.x - origin.x) * remaining / size,
        y: origin.y + (end.y - origin.y) * remaining / size,
      } };
    }
    remaining -= size;
  }
  return { length, midpoint: point };
}

export function flowDuration(length: number, speed: number) {
  return Math.min(1600, Math.max(115, (330 + 1.1 * length) / speed));
}

export function advanceFlow(progress: number, delta: number, duration: number) {
  return Math.min(1, progress + Math.max(0, delta) / duration);
}
