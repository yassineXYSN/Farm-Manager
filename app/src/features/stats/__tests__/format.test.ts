import { formatPart } from '../format';

const NBSP = '\u00a0';

describe('formatPart', () => {
  it.each([
    [0.234, `23${NBSP}%`],
    [0.5, `50${NBSP}%`],
    [1, `100${NBSP}%`],
    [0, `0${NBSP}%`],
  ])('writes a share of %d as %j', (part, expected) => {
    expect(formatPart(part)).toBe(expected);
  });

  it('never rounds a real share down to nothing, nor a partial one up to everything', () => {
    expect(formatPart(0.003)).toBe(`<${NBSP}1${NBSP}%`);
    expect(formatPart(0.997)).toBe(`>${NBSP}99${NBSP}%`);
  });
});

it('uses non-breaking spaces, so "23 %" never wraps apart', () => {
  expect(formatPart(0.234)).toBe('23 %');
});
