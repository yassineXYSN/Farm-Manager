import { clampTranslation, fitSize, zoomAround } from '../zoom';

it('fits an image inside the screen, keeping its shape', () => {
  expect(fitSize({ width: 2000, height: 2828 }, { width: 400, height: 800 })).toEqual({ width: 400, height: 565.6 });
  expect(fitSize({ width: 3000, height: 1000 }, { width: 400, height: 800 })).toEqual({ width: 400, height: 400 / 3 });
});

describe('clampTranslation', () => {
  const view = { width: 400, height: 800 };
  const content = { width: 400, height: 565.6 };

  it('keeps an unzoomed image still', () => {
    expect(clampTranslation({ x: 50, y: -30 }, 1, content, view)).toEqual({ x: 0, y: 0 });
  });

  it('lets a zoomed image move only until its edge reaches the screen edge', () => {
    // At ×2: 800 × 1131.2 in a 400 × 800 view — 200 px each side, 165.6 px up and down.
    const edge = clampTranslation({ x: 500, y: -500 }, 2, content, view);
    expect(edge.x).toBe(200);
    expect(edge.y).toBeCloseTo(-165.6);
    expect(clampTranslation({ x: -50, y: 20 }, 2, content, view)).toEqual({ x: -50, y: 20 });
  });
});

describe('zoomAround', () => {
  const view = { width: 400, height: 800 };

  it('zooms around the centre without moving it', () => {
    expect(zoomAround({ x: 200, y: 400 }, 1, 2, { x: 0, y: 0 }, view)).toEqual({ x: 0, y: 0 });
  });

  it('keeps the point under the fingers where it is', () => {
    // A point 100 px right of the centre stays 100 px right of it at ×2: the image moves left by 100.
    expect(zoomAround({ x: 300, y: 400 }, 1, 2, { x: 0, y: 0 }, view)).toEqual({ x: -100, y: 0 });
    expect(zoomAround({ x: 300, y: 400 }, 2, 1, { x: -100, y: 0 }, view)).toEqual({ x: 0, y: 0 });
  });
});
