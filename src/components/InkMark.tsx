import { Ink, svgPath, type Mark } from '@/lib/signature';

export function InkMark({ mark }: { mark: Mark }) {
  const fill = mark.kind === 'type';
  return (
    <path
      d={svgPath(mark.commands)}
      fill={fill ? Ink[mark.ink] : 'none'}
      stroke={fill ? 'none' : Ink[mark.ink]}
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={3.5}
    />
  );
}
