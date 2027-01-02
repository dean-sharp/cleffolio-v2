import { type ReactNode, useEffect, useRef } from 'react';

/** Scrolls to a notice when it appears, because what was pressed can be a long way below it. */
export function ScrolledTo({ children }: { children: ReactNode }) {
  const place = useRef<HTMLDivElement>(null);
  useEffect(() => {
    place.current?.scrollIntoView({ block: 'nearest' });
  }, []);
  return <div ref={place}>{children}</div>;
}
