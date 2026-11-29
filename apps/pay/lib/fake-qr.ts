/**
 * Decorative mark for the simulated ticket.
 * The grid is a hash of the funding id plus three finder squares.
 * It is not a bank QR and encodes no payment data.
 */

const SIZE = 25;

export function fakeQrModules(id: string): boolean[][] {
  const bits = hashBits(id, SIZE * SIZE);
  const grid: boolean[][] = [];
  for (let y = 0; y < SIZE; y += 1) {
    const row: boolean[] = [];
    for (let x = 0; x < SIZE; x += 1) {
      const mark = finder(x, y);
      row.push(mark === null ? bits[y * SIZE + x] === 1 : mark);
    }
    grid.push(row);
  }
  return grid;
}

/** Black border and black core. The ring between them stays white. */
function finder(x: number, y: number): boolean | null {
  const corners: Array<[number, number]> = [
    [0, 0],
    [SIZE - 7, 0],
    [0, SIZE - 7],
  ];
  for (const corner of corners) {
    const cx = corner[0];
    const cy = corner[1];
    if (x < cx || y < cy || x >= cx + 7 || y >= cy + 7) continue;
    const lx = x - cx;
    const ly = y - cy;
    const border = lx === 0 || ly === 0 || lx === 6 || ly === 6;
    const core = lx >= 2 && lx <= 4 && ly >= 2 && ly <= 4;
    return border || core;
  }
  return null;
}

function hashBits(id: string, count: number): number[] {
  let state = 2166136261;
  for (let i = 0; i < id.length; i += 1) {
    state ^= id.charCodeAt(i);
    state = Math.imul(state, 16777619);
  }
  const bits: number[] = [];
  for (let i = 0; i < count; i += 1) {
    state = Math.imul(state ^ (state >>> 15), 2246822507);
    state = state ^ (state >>> 13);
    bits.push(state & 1);
  }
  return bits;
}
