/** Draw an unwrapped sequence of shoreline angles using circular SVG arcs. */
export function shoreTrace(angles: readonly number[], cx = 300, cy = 300, radius = 210): string {
  if (angles.length < 2) return '';
  const point = (a: number) => [cx + radius * Math.cos(a), cy + radius * Math.sin(a)];
  const start = point(angles[0]);
  let path = `M${start[0]},${start[1]}`;
  let segmentStart = angles[0], last = angles[0], direction = 0;
  const append = (from: number, to: number) => {
    const turn = to - from;
    if (Math.abs(turn) < 1e-10) return;
    // SVG cannot represent a full circle with one arc; half-turns also retain loops.
    const pieces = Math.ceil(Math.abs(turn) / Math.PI);
    for (let i = 1; i <= pieces; i++) {
      const end = point(from + turn * i / pieces);
      path += `A${radius},${radius} 0 0,${turn > 0 ? 1 : 0} ${end[0]},${end[1]}`;
    }
  };
  for (const angle of angles.slice(1)) {
    const nextDirection = Math.sign(angle - last);
    if (nextDirection && direction && nextDirection !== direction) {
      append(segmentStart, last);
      segmentStart = last;
    }
    if (nextDirection) direction = nextDirection;
    last = angle;
  }
  append(segmentStart, last);
  return path;
}
