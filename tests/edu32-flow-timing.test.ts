import { describe, expect, it } from 'vitest';
import { advanceFlow, flowDuration, measureFlow } from '../src/components/edu32/flowTiming';

describe('tiempo de presentación EDU-32', () => {
  it('mide conexiones ortogonales cortas y en sentido inverso', () => {
    expect(measureFlow('M584 468 V490')).toEqual({ length: 22, midpoint: { x: 584, y: 479 } });
    expect(measureFlow('M70.5 32 H30 V-10 H15')).toEqual({ length: 97.5, midpoint: { x: 30, y: 23.75 } });
  });

  it('adapta la duración a la longitud y conserva los límites de tiempo', () => {
    expect(flowDuration(300, 2)).toBeGreaterThan(flowDuration(22, 2));
    expect(flowDuration(22, 8)).toBe(115);
    expect(flowDuration(1200, 0.5)).toBe(3200);
    expect(flowDuration(300, 0.125)).toBe(flowDuration(300, 0.25) * 2);
    expect(flowDuration(300, 0.25)).toBe(flowDuration(300, 0.5) * 2);
    expect(flowDuration(300, 0.5)).toBe(flowDuration(300, 1) * 2);
  });

  it('continúa desde la misma posición al cambiar velocidad y se detiene al llegar', () => {
    const progress = advanceFlow(0, 60, flowDuration(200, 1));
    expect(advanceFlow(progress, 0, flowDuration(200, 4))).toBe(progress);
    expect(advanceFlow(progress, 20, flowDuration(200, 4))).toBeGreaterThan(progress);
    expect(advanceFlow(progress, 500, flowDuration(200, 4))).toBe(1);
  });
});
