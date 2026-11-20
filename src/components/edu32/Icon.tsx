const SHAPES = {
  chip: 'M7 7h10v10H7zM3 9h4m-4 6h4m10-6h4m-4 6h4M9 3v4m6-4v4M9 17v4m6-4v4m-5-10h4v4h-4z',
  play: 'M8 5v14l12-7z',
  pause: 'M9 5v14m6-14v14',
  step: 'M5 5v14l10-7zM19 5v14',
  micro: 'M3 12h4l3-7 4 14 3-7h4',
  reset: 'M4 11a8 8 0 1 1 2 7M4 5v6h6',
  left: 'm15 6-6 6 6 6',
  right: 'm9 6 6 6-6 6',
  arrow: 'M5 12h14m-6-6 6 6-6 6',
} as const;

export default function Icon({ name }: { name: keyof typeof SHAPES }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">
      <path d={SHAPES[name]} />
    </svg>
  );
}
