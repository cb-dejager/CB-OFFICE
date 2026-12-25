import { isDay } from './office';

// The only persisted graphics are bounded numeric drawing commands. No uploaded SVG or HTML.
export const Ink = { blue: '#193fa7', black: '#16172a' } as const;
export type InkName = keyof typeof Ink;
export type Point = [number, number];
export type PenCommand =
  | ['M' | 'L', number, number]
  | ['Q', number, number, number, number]
  | ['C', number, number, number, number, number, number]
  | ['Z'];
export type Mark = { kind: 'pen' | 'type'; ink: InkName; commands: PenCommand[]; date?: string };
export const MAX_SIGNATURE_SIZE = 148000;
export const sampleMark = 'sample:office:1';
// Fixed sketch available in the shared demo instead of storing personal handwriting there.
const demo: Mark = {
  kind: 'pen',
  ink: 'blue',
  commands: [
    ['M', 60, 134],
    ['Q', 117, 22, 133, 25],
    ['Q', 125, 50, 76, 126],
    ['M', 41, 68],
    ['C', 63, 36, 174, 2, 188, 39],
    ['C', 221, 123, 49, 168, 42, 139],
    ['Q', 35, 127, 113, 118],
    ['M', 166, 123],
    ['C', 193, 121, 221, 80, 199, 89],
    ['C', 165, 103, 141, 156, 216, 117],
    ['Q', 246, 94, 247, 83],
    ['L', 218, 134],
    ['Q', 280, 66, 277, 92],
    ['L', 257, 132],
    ['Q', 326, 64, 307, 104],
    ['Q', 270, 162, 341, 107],
    ['C', 385, 49, 311, 141, 347, 131],
    ['C', 374, 123, 391, 81, 372, 93],
    ['Q', 382, 129, 492, 54],
    ['M', 182, 157],
    ['Q', 395, 107, 526, 123],
  ],
};
export function decodeMark(value?: string | null): Mark | null {
  if (!value || typeof value !== 'string' || value.length > MAX_SIGNATURE_SIZE) return null;
  if (value === sampleMark) return demo;
  try {
    const { kind, ink, commands, date } = JSON.parse(value);
    if (date !== undefined && !isDay(date)) return null;
    if (
      (kind !== 'pen' && kind !== 'type') ||
      (ink !== 'blue' && ink !== 'black') ||
      !Array.isArray(commands) ||
      commands.length < 2 ||
      commands.length > 4300 ||
      commands[0]?.[0] !== 'M'
    )
      return null;
    let segments = 0;
    for (const row of commands) {
      if (!Array.isArray(row)) return null;
      const len =
        row[0] === 'M' || row[0] === 'L'
          ? 3
          : row[0] === 'Q'
            ? 5
            : row[0] === 'C'
              ? 7
              : row[0] === 'Z'
                ? 1
                : 0;
      if (!len || row.length !== len) return null;
      for (let i = 1; i < len; i++)
        if (!Number.isFinite(row[i]) || row[i] < 0 || row[i] > (i % 2 === 1 ? 600 : 180)) return null;
      if (row[0] !== 'M' && row[0] !== 'Z') segments++;
    }
    return segments ? { kind, ink, commands, date } : null;
  } catch {
    return null;
  }
}
export function encodeMark(mark: Mark) {
  const value = JSON.stringify(mark);
  if (!decodeMark(value)) throw new Error('Invalid graph');
  return value;
}
export function svgPath(commands: PenCommand[]) {
  return commands.map((row) => row.join(' ')).join(' ');
}

export function penCommands(strokes: Point[][]): PenCommand[] {
  const out: PenCommand[] = [];
  for (const line of strokes) {
    if (!line.length) continue;
    out.push(['M', ...line[0]]);
    for (let i = 1; i < line.length - 1; i++) {
      const [x, y] = line[i],
        [nextX, nextY] = line[i + 1];
      out.push(['Q', x, y, (x + nextX) / 2, (y + nextY) / 2]);
    }
    const [x, y] = line[line.length - 1];
    out.push(['L', line.length > 1 ? x : Math.min(x + 0.2, 600), y]);
  }
  return out;
}
// Bound the writing itself rather than the input pad. A small mobile signature must stay legible.
export function fitMark(commands: PenCommand[], padding = 12): PenCommand[] {
  let left = Infinity,
    right = -Infinity,
    top = Infinity,
    bottom = -Infinity;
  for (const [, ...values] of commands) {
    for (let i = 0; i < values.length; i += 2) {
      left = Math.min(left, values[i]);
      right = Math.max(right, values[i]);
      top = Math.min(top, values[i + 1]);
      bottom = Math.max(bottom, values[i + 1]);
    }
  }
  const w = right - left,
    h = bottom - top;
  if (w < 4 || h < 3) throw new Error('Too small');
  const scale = Math.min((600 - 2 * padding) / w, (180 - 2 * padding) / h);
  return commands.map(
    ([op, ...values]) =>
      [
        op,
        ...values.map((n, i) => {
          const value =
            i % 2 === 0 ? (n - left) * scale + padding : (n - top) * scale + (180 - h * scale) / 2;
          return Math.round(value * 10) / 10;
        }),
      ] as PenCommand,
  );
}
