export function bindARGestures(surface, { tap, rotate, scale }) {
  const pointers = new Map();
  let start;
  let isTap = false;
  const tapSlop = 8;
  const maxTapDuration = 400;
  const point = (event) => ({ x: event.clientX, y: event.clientY });
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const span = () => {
    const [a, b] = pointers.values();
    return distance(a, b);
  };

  surface.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    const position = point(event);
    pointers.set(event.pointerId, position);
    surface.setPointerCapture(event.pointerId);
    isTap = pointers.size === 1;
    if (isTap) start = { ...position, time: event.timeStamp };
  });

  surface.addEventListener('pointermove', (event) => {
    const previous = pointers.get(event.pointerId);
    if (!previous) return;
    const position = point(event);
    if (pointers.size > 1) {
      const before = span();
      pointers.set(event.pointerId, position);
      const after = span();
      if (before >= 1 && after >= 1) scale(after / before);
      return;
    }

    pointers.set(event.pointerId, position);
    const origin = isTap ? start : previous;
    if (isTap && distance(start, position) < tapSlop) return;
    isTap = false;
    rotate((position.x - origin.x) / Math.max(surface.clientWidth, 1));
  });

  function finish(event, allowTap) {
    if (!pointers.has(event.pointerId)) return;
    const position = point(event);
    const shouldTap = allowTap && isTap && distance(start, position) < tapSlop
      && event.timeStamp - start.time <= maxTapDuration;
    pointers.delete(event.pointerId);
    isTap = false;
    if (!shouldTap) return;

    const { left, top, width, height } = surface.getBoundingClientRect();
    if (width && height) tap(2 * (position.x - left) / width - 1, 1 - 2 * (position.y - top) / height);
  }

  surface.addEventListener('pointerup', (event) => finish(event, true));
  surface.addEventListener('pointercancel', (event) => finish(event, false));
  surface.addEventListener('lostpointercapture', (event) => finish(event, false));

  return () => {
    pointers.clear();
    isTap = false;
  };
}