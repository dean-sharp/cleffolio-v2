const paths = {
  library: 'M4 4h4v16H4zM8 4h4v16H8zM15 4.5l4.5 15',
  household: 'M4 10.5 12 4l8 6.5V20H4zM9.5 20v-6h5v6',
  practice: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 7.5V12l3 2',
  more: 'M4 6.5h16M4 12h16M4 17.5h16',
  forward: 'm9 5 7 7-7 7',
  back: 'm15 5-7 7 7 7',
  close: 'm6.5 6.5 11 11m0-11-11 11',
  done: 'm5.5 12.5 4.5 4.5 9-10',
  needed: 'M12 5a7 7 0 1 0 0 14 7 7 0 0 0 0-14',
  attention: 'M12 4 2.5 20h19zM12 10v4.5M12 17v.5',
};

export type IconName = keyof typeof paths;

/** Decoration only. Whatever it sits in needs a label of its own. */
export function Icon({ name }: { name: IconName }) {
  return (
    <svg
      className="icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name]} />
    </svg>
  );
}
