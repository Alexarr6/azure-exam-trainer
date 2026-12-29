const icons = {
  more: 'M5 11a1 1 0 1 0 0 2 1 1 0 1 0 0-2m7 0a1 1 0 1 0 0 2 1 1 0 1 0 0-2m7 0a1 1 0 1 0 0 2 1 1 0 1 0 0-2',
  trash: 'M3 6h18M9 6V3h6v3M5 6l1 14h12l1-14m-9 4v6m4-6v6',
  book: 'M12 6C8.5 4 5 4 2 5v14c3-1 6.5-1 10 1 3.5-2 7-2 10-1V5c-3-1-6.5-1-10 1v14',
  folder: 'M2.5 7V5a1 1 0 0 1 1-1H9l2 3h9.5a1 1 0 0 1 1 1v10a2 2 0 0 1-2 2h-15a2 2 0 0 1-2-2V7Zm0 3h19',
  play: 'M8 5a1 1 0 0 1 1.5-.86l11 7a1 1 0 0 1 0 1.72l-11 7A1 1 0 0 1 8 19V5Z',
  upload: 'M12 15V3m-5 5 5-5 5 5M4 14v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4',
  right: 'M5 12h14m-6-6 6 6-6 6',
  left: 'M19 12H5m6-6-6 6 6 6',
  next: 'm9 6 6 6-6 6',
  prev: 'm15 6-6 6 6 6',
  check: 'M4 12.5 9.5 18 20 6',
  close: 'M6 6l12 12M18 6 6 18',
  file: 'M5 4a1 1 0 0 1 1-1h8l5 5v12a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4Zm9-1v6h5M9 13h6m-6 4h4',
  pages: 'M4 6h13a1 1 0 0 1 1 1v14H4zM7 3h14v15M8 11h6m-6 4h4',
  lock: 'M6 10h12a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2Zm1 0V7a5 5 0 1 1 10 0v3m-5 4v3',
  info: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM12 11v5m0-9v.4',
  reset: 'M3 5v6h6M3 11a9 9 0 1 1 2 7',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0Zm-2 5 6 6',
  shuffle: 'M3 6h3c5 0 7 12 12 12h3m-3-3 3 3-3 3M3 18h3q2 0 4-3m4-6q2-3 4-3h3m-3-3 3 3-3 3',
  grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  star: 'm12 2 2.5 7.5L22 12l-7.5 2.5L12 22l-2.5-7.5L2 12l7.5-2.5Z',
  clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM12 7v5l3 2',
  flag: 'M5 21V4C10 1 15 8 20 4v10c-5 4-10-3-15 0',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Zm13 0a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z',
};

export function Icon({ name, size = 20 }: { name: keyof typeof icons; size?: number }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round">
      <path d={icons[name]} />
    </svg>
  );
}

export function Wordmark() {
  return (
    <span className="brand">
      <svg width="37" height="37" viewBox="0 0 40 40" aria-hidden="true">
        <path fill="#3154e6" d="M3 6q0-2 2-1l12 4q2 1 2 3v23L5 30q-2-.7-2-3z" />
        <path fill="#163297" d="m19 35 15-5q3-1 3-4V5L21 10q-2 1-2 3z" />
        <path fill="#5c86ff" d="M19 35c1-8 7-9 13-13V1L22 7q-3 2-3 5z" />
      </svg>
      Azure <span>Trainer</span>
    </span>
  );
}
