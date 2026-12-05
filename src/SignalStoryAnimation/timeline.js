// Small, dependency-free helpers for a time-driven choreography.
// Every visual property in the scene is a pure function of the master clock `t`,
// so the sequence can be paused, scrubbed and replayed deterministically.

export const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
export const lerp = (a, b, p) => a + (b - a) * p;
export const P = (x, y) => ({ x, y });

export const ease = {
  linear: (p) => p,
  inCubic: (p) => p * p * p,
  outCubic: (p) => 1 - Math.pow(1 - p, 3),
  outQuart: (p) => 1 - Math.pow(1 - p, 4),
  inOutCubic: (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2),
  inOutSine: (p) => -(Math.cos(Math.PI * p) - 1) / 2,
  outBack: (p, s = 1.70158) => {
    const c3 = s + 1;
    return 1 + c3 * Math.pow(p - 1, 3) + s * Math.pow(p - 1, 2);
  },
  outSoftBack: (p) => ease.outBack(p, 1.05),
};

/** Eased 0→1 progress of `t` through the window [s, e]. */
export const prog = (t, s, e, fn = ease.inOutCubic) => fn(clamp((t - s) / (e - s)));
export const progW = (t, w, fn) => prog(t, w[0], w[1], fn);

/** Fade in over [a,b] and (optionally) out over [c,d]. */
export const fade = (t, a, b, c, d) => {
  const i = prog(t, a, b, ease.inOutSine);
  if (c === undefined) return i;
  return Math.min(i, 1 - prog(t, c, d, ease.inOutSine));
};

/** A one-shot bump: 0 → 1 → 0 over [s,e]. */
export const bump = (t, s, e) => Math.sin(Math.PI * clamp((t - s) / (e - s)));

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
export const mix = (a, b, p) => {
  const A = hex(a);
  const B = hex(b);
  const q = clamp(p);
  return `rgb(${A.map((v, i) => Math.round(lerp(v, B[i], q))).join(',')})`;
};

export const cubicPts = (p0, p1, p2, p3, n = 48) =>
  Array.from({ length: n + 1 }, (_, i) => {
    const u = i / n;
    const v = 1 - u;
    return {
      x: v * v * v * p0.x + 3 * v * v * u * p1.x + 3 * v * u * u * p2.x + u * u * u * p3.x,
      y: v * v * v * p0.y + 3 * v * v * u * p1.y + 3 * v * u * u * p2.y + u * u * u * p3.y,
    };
  });

export const quadPts = (p0, p1, p2, n = 32) =>
  Array.from({ length: n + 1 }, (_, i) => {
    const u = i / n;
    const v = 1 - u;
    return {
      x: v * v * p0.x + 2 * v * u * p1.x + u * u * p2.x,
      y: v * v * p0.y + 2 * v * u * p1.y + u * u * p2.y,
    };
  });

export const circlePts = (c, r, n = 72, start = -Math.PI / 2) =>
  Array.from({ length: n + 1 }, (_, i) => {
    const a = start + (i / n) * Math.PI * 2;
    return { x: c.x + Math.cos(a) * r, y: c.y + Math.sin(a) * r };
  });

/**
 * A polyline "track": arc-length parameterised so things can travel along it
 * and so any sub-range of it can be drawn (works with dashed strokes too).
 */
export function track(points) {
  const cum = [0];
  for (let i = 1; i < points.length; i++) {
    cum.push(cum[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y));
  }
  const total = cum[cum.length - 1] || 1;
  const locate = (p) => {
    const d = clamp(p) * total;
    let i = 1;
    while (i < cum.length - 1 && cum[i] < d) i++;
    const seg = cum[i] - cum[i - 1] || 1;
    const f = (d - cum[i - 1]) / seg;
    const a = points[i - 1];
    const b = points[i];
    return { i, x: lerp(a.x, b.x, f), y: lerp(a.y, b.y, f), angle: Math.atan2(b.y - a.y, b.x - a.x) };
  };
  const f = (n) => n.toFixed(1);
  return {
    points,
    total,
    cum,
    at: locate,
    d(p0 = 0, p1 = 1) {
      if (p1 <= p0 + 1e-4) return '';
      const a = locate(p0);
      const b = locate(p1);
      let s = `M${f(a.x)} ${f(a.y)}`;
      for (let k = a.i; k < b.i; k++) s += ` L${f(points[k].x)} ${f(points[k].y)}`;
      return s + ` L${f(b.x)} ${f(b.y)}`;
    },
  };
}

/** Piecewise-linear keyframe interpolation for numbers keyed on time. */
export function keyframes(t, frames, fn = ease.inOutCubic) {
  if (t <= frames[0].t) return frames[0];
  for (let i = 1; i < frames.length; i++) {
    const a = frames[i - 1];
    const b = frames[i];
    if (t <= b.t) {
      const p = prog(t, a.t, b.t, fn);
      const out = { t };
      for (const k of Object.keys(b)) if (k !== 't') out[k] = lerp(a[k], b[k], p);
      return out;
    }
  }
  return frames[frames.length - 1];
}
