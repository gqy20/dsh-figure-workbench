import type { DiffLine } from './types.js';

export function diffLines(before: string, after: string): DiffLine[] {
  const left = before.split('\n');
  const right = after.split('\n');
  const result: DiffLine[] = [];
  let i = 0;
  while (i < left.length && left[i] === right[i]) {
    result.push({ kind: 'same', text: left[i], left: i + 1, right: i + 1 });
    i++;
  }
  let j = i;
  let endLeft = left.length, endRight = right.length;
  while (endLeft > i && endRight > j && left[endLeft - 1] === right[endRight - 1]) {
    endLeft--;
    endRight--;
  }
  // Bound the LCS workspace to ~4 MiB. For large edits show a replacement
  // between the common ends, preserving every line and its original number.
  const rows = endLeft - i, cols = endRight - j;
  if (rows && cols && rows * cols <= 1_000_000) {
    const offset = i;
    const stride = cols + 1;
    const table = new Uint32Array((rows + 1) * stride);
    for (let a = rows - 1; a >= 0; a--) {
      for (let b = cols - 1; b >= 0; b--) {
        const k = a * stride + b;
        table[k] = left[a + offset] === right[b + offset]
          ? table[k + stride + 1] + 1
          : Math.max(table[k + stride], table[k + 1]);
      }
    }
    while (i < endLeft && j < endRight) {
      const k = (i - offset) * stride + j - offset;
      if (left[i] === right[j]) {
        result.push({ kind: 'same', text: left[i], left: ++i, right: ++j });
      } else if (table[k + stride] >= table[k + 1]) {
        result.push({ kind: 'remove', text: left[i], left: ++i, right: null });
      } else {
        result.push({ kind: 'add', text: right[j], left: null, right: ++j });
      }
    }
  }
  while (i < endLeft) result.push({ kind: 'remove', text: left[i], left: ++i, right: null });
  while (j < endRight) result.push({ kind: 'add', text: right[j], left: null, right: ++j });
  while (i < left.length) result.push({ kind: 'same', text: left[i], left: ++i, right: ++j });
  return result;
}
