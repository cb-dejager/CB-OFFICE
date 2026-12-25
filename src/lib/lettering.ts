import type { Font } from 'opentype.js';
import { fitMark, type PenCommand } from './signature';

// Loaded only for typed signatures. Both the preview and PDF get the same glyph outlines.
let typeface: Font | undefined;
export async function lettering(value: string) {
  if (!typeface) {
    const [fontBytes, opentype] = await Promise.all([
      fetch('/brand/type/Allura-Regular.ttf').then((res) => res.arrayBuffer()),
      import('opentype.js'),
    ]);
    typeface = opentype.parse(fontBytes);
  }
  const name = value.trim().normalize('NFC');
  if (!name || name.length > 40 || Array.from(name).some((ch) => !typeface?.hasChar(ch)))
    throw new Error('Unsupported input');
  const path = typeface.getPath(name, 0, 0, 100);
  const commands = path.commands.map((item): PenCommand => {
    switch (item.type) {
      case 'M':
      case 'L':
        return [item.type, item.x, item.y];
      case 'Q':
        return ['Q', item.x1, item.y1, item.x, item.y];
      case 'C':
        return ['C', item.x1, item.y1, item.x2, item.y2, item.x, item.y];
      case 'Z':
        return ['Z'];
    }
  });
  return fitMark(commands);
}
