export interface HorizontalSpan {
  left: number;
  right: number;
}

/**
 * How to fit a marking on the page: how far to move it, then how much to shrink it from its left
 * edge. It moves left as far as it must, and shrinks only if there still isn't room.
 */
export function fitMarking(
  marking: HorizontalSpan,
  page: HorizontalSpan,
): { shift: number; scale: number } {
  const width = marking.right - marking.left;
  if (width <= 0 || marking.right <= page.right) return { shift: 0, scale: 1 };
  const scale = Math.min(1, (page.right - page.left) / width);
  return { shift: page.right - width * scale - marking.left, scale };
}

interface Point {
  x: number;
  y: number;
}

/** An SVG transform that moves a point to a new place and scales everything around it. */
export function scaleAbout(point: Point, movedTo: Point, scale: number): string {
  return [
    `translate(${String(movedTo.x)} ${String(movedTo.y)})`,
    `scale(${String(scale)})`,
    `translate(${String(-point.x)} ${String(-point.y)})`,
  ].join(' ');
}
