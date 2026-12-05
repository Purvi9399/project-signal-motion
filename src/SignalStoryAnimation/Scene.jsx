// The choreography. Every element below persists across the film and is drawn
// as a pure function of the master clock `t` (seconds). No scene swaps.
import {
  AGENT, ARCHIVE, AUDIT_PARK, AUDIT_ROUTE, BOUNDARY, COLORS as C, CUE, EVENT, EVENTS,
  F1_REST, F2_REST, GHOST, GOV, INSTRUMENT_LABELS, LANE_A, LANE_C, LANE_LABELS, NEXT_EVENT,
  POLICY_EDGE, POLICY_START, QUEUE, RUG_Y, VERIFY, WAVE,
} from './config';
import {
  P, bump, circlePts, clamp, cubicPts, ease, fade, lerp, mix, prog, progW, quadPts, track,
} from './timeline';

// ── Static tracks (built once) ───────────────────────────────────────────────
const tgt = (id) => EVENT[id].target;
const LANE_A_TRACK = track(LANE_A.map(tgt));
const LANE_C_TRACK = track(LANE_C.map(tgt));
const CROSSING_TRACK = track([tgt('U4'), tgt('U5')]);
const SHARED_TRACK = track([tgt('S5'), tgt('U5')]);
const AUDIT_TRACK = track(AUDIT_ROUTE.map(tgt));
const TAG_TRACK = track([...AUDIT_ROUTE].reverse().map(tgt));
const HANDOFF_TRACK = track(quadPts(P(512, 486), P(560, 400), P(AUDIT_PARK.x - 8, AUDIT_PARK.y - 4)));
const F1_TRAVEL = track(cubicPts(P(503, 506), P(640, 522), P(700, VERIFY.y), P(VERIFY.x, VERIFY.y)));
const F2_TRAVEL_END = QUEUE;
const F1_TO_ARCHIVE = track([
  ...cubicPts(F1_REST, P(940, 262), P(GOV.x - 10, GOV.y - 30), GOV, 24),
  P(ARCHIVE.x + 11, ARCHIVE.rows[2]),
]);
const REQUEST_TRACK = track([
  ...cubicPts(P(GOV.x, GOV.y + 17), P(GOV.x, 440), P(950, GHOST.y), P(870, GHOST.y), 30),
  P(GHOST.x + 9, GHOST.y),
]);
const RECORD_TRACK = track([P(GOV.x + 17, GOV.y), P(ARCHIVE.x - 2, ARCHIVE.rows[2])]);
const AUTHORITY_TRACK = track(circlePts(GOV, 17));
const MEMORY_TRACK = track(
  cubicPts(P(ARCHIVE.x + 32, 366), P(ARCHIVE.x + 32, 690), P(AGENT.x, 690), P(AGENT.x, AGENT.y + 12), 90),
);

// ── Event motion ────────────────────────────────────────────────────────────
function eventPos(e, t) {
  const sp = prog(t, e.spawn, e.spawn + CUE.spawnTravel, ease.outCubic);
  let x = lerp(AGENT.x, e.scatter.x, sp);
  let y = lerp(AGENT.y, e.scatter.y, sp);
  const dx = e.scatter.x - AGENT.x;
  const dy = e.scatter.y - AGENT.y;
  const L = Math.hypot(dx, dy) || 1;
  const bend = Math.sin(Math.PI * sp) * e.spawnArc;
  x += (-dy / L) * bend;
  y += (dx / L) * bend;
  // gentle idle wander while the agent is still working
  const settle = 1 - prog(t, e.migrate, e.migrate + 0.6, ease.inOutSine);
  const live = prog(t, e.spawn + 0.6, e.spawn + 1.6, ease.inOutSine) * settle;
  x += live * 5 * Math.sin(t * 0.8 + e.phase);
  y += live * 4 * Math.cos(t * 0.65 + e.phase * 1.3);
  // migrate into the signal it belongs to
  const m = prog(t, e.migrate, e.migrate + CUE.migrateDur, ease.inOutCubic);
  if (m > 0) {
    const mx = e.target.x - x;
    const my = e.target.y - y;
    const ML = Math.hypot(mx, my) || 1;
    const mb = Math.sin(Math.PI * m) * e.migrateArc;
    x = lerp(x, e.target.x, m) + (-my / ML) * mb;
    y = lerp(y, e.target.y, m) + (mx / ML) * mb;
  }
  return { x, y };
}

// Waveform = smoothed density of the test/retry events beneath it (an
// aggregate, not one point per event). The retry burst *is* the spike.
function makeCurve(rugXs, amp) {
  return (x) => {
    let s = 0;
    for (const xi of rugXs) s += Math.exp(-0.5 * ((x - xi) / WAVE.bw) ** 2);
    return WAVE.base - amp * WAVE.h * Math.pow(s, WAVE.pow);
  };
}
const sampleCurve = (fy, x0, x1, step = 4) => {
  const pts = [];
  for (let x = x0; x <= x1; x += step) pts.push(P(x, fy(x)));
  return pts;
};

// Moves through a list of hops; each hop lifts slightly like a small jump.
function hopper(t, start, hops, resolve) {
  let cur = start;
  for (const h of hops) {
    const to = resolve(h.to);
    if (t <= h.at[0]) return { ...cur };
    if (t < h.at[1]) {
      const raw = clamp((t - h.at[0]) / (h.at[1] - h.at[0]));
      const p = ease.outCubic(raw);
      return { x: lerp(cur.x, to.x, p), y: lerp(cur.y, to.y, p) - 16 * Math.sin(Math.PI * raw) };
    }
    cur = to;
  }
  return { ...cur };
}

// ── Small drawing primitives ─────────────────────────────────────────────────
function Label({ x, y, children, fs, opacity, color = C.steel, anchor = 'start', size = 11 }) {
  if (opacity <= 0.001) return null;
  return (
    <text
      x={x}
      y={y}
      className="ssa-label"
      fontSize={size * fs}
      fill={color}
      opacity={opacity}
      textAnchor={anchor}
    >
      {children}
    </text>
  );
}

function Brackets({ x, y, w, h, arm = 8, color, sw, rot = 0, opacity = 1, scale = 1 }) {
  const hw = w / 2;
  const hh = h / 2;
  const a = Math.min(arm, hw, hh);
  const d =
    `M${-hw} ${-hh + a}V${-hh}H${-hw + a}M${hw - a} ${-hh}H${hw}V${-hh + a}` +
    `M${hw} ${hh - a}V${hh}H${hw - a}M${-hw + a} ${hh}H${-hw}V${hh - a}`;
  return (
    <path
      d={d}
      transform={`translate(${x} ${y}) rotate(${rot}) scale(${scale})`}
      fill="none"
      stroke={color}
      strokeWidth={sw}
      strokeLinecap="round"
      strokeLinejoin="round"
      opacity={opacity}
    />
  );
}

/** A finding: an outline that must align with the verification frame. */
function Token({ x, y, w, h, rx, rot, stroke, sw, opacity, scale = 1, gap = 0, fill = C.bg, fillOpacity = 0.85 }) {
  if (opacity <= 0.001 || scale <= 0.001) return null;
  const r = Math.min(rx, w / 2, h / 2);
  const per = 2 * (w + h) - 8 * r + 2 * Math.PI * r;
  // the gap (missing context) sits centred on the left side
  const sCentre = per - (Math.PI * r) / 2 - (h - 2 * r) / 2;
  const g = gap * per;
  const dash = gap > 0 ? { strokeDasharray: `${per - g} ${g}`, strokeDashoffset: per - g / 2 - sCentre } : {};
  return (
    <g transform={`translate(${x} ${y}) rotate(${rot}) scale(${scale})`} opacity={opacity}>
      <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={r} fill={fill} fillOpacity={fillOpacity} />
      <rect
        x={-w / 2}
        y={-h / 2}
        width={w}
        height={h}
        rx={r}
        fill="none"
        stroke={stroke}
        strokeWidth={sw}
        strokeLinecap="round"
        {...dash}
      />
    </g>
  );
}

const Check = ({ x, y, color, opacity, k }) =>
  opacity > 0.001 ? (
    <path
      d="M-3.2 0 L-1 2.4 L3.4 -2.6"
      transform={`translate(${x} ${y}) scale(${k})`}
      fill="none"
      stroke={color}
      strokeWidth={1.3}
      strokeLinecap="round"
      strokeLinejoin="round"
      opacity={opacity}
    />
  ) : null;

// ── Scene ────────────────────────────────────────────────────────────────────
export default function Scene({ t, k = 1, fs = 1 }) {
  const sw = 1.35 * k;
  const thin = 1 * k;

  // events
  const pos = {};
  for (const e of EVENTS) pos[e.id] = eventPos(e, t);

  // Beat 2 · signals
  const rugXs = EVENTS.filter((e) => e.lane === 'B').map((e) => pos[e.id].x);
  const amp = Math.max(0, progW(t, CUE.waveAmp, ease.outSoftBack));
  const curveY = makeCurve(rugXs, amp);
  const waveTrack = track(sampleCurve(curveY, WAVE.x0, WAVE.x1));
  const spikeTrack = track(sampleCurve(curveY, WAVE.spike[0], WAVE.spike[1], 2));
  const pLaneA = progW(t, CUE.laneA, ease.inOutSine);
  const pWave = progW(t, CUE.waveDraw, ease.inOutSine);
  const pLaneC = progW(t, CUE.laneC, ease.inOutSine);
  const pBoundary = progW(t, CUE.boundary, ease.inOutSine);
  const pShared = progW(t, CUE.shared, ease.inOutSine);
  const laneLabelO = fade(t, ...CUE.laneLabels) * lerp(0.8, 0.5, prog(t, 9, 9.6));
  const evidenceDim = lerp(1, 0.55, progW(t, CUE.evidenceDim, ease.inOutSine));

  // Beat 3 · Anomaly detection — a scanning ring that rides the waveform,
  // overshoots the spike, does a double-take, then pulses.
  const anomalyO = fade(t, CUE.anomalyIn[0], CUE.anomalyIn[0] + 0.3);
  let ax;
  if (t < CUE.anomalyScan[0]) ax = WAVE.x0 + 10;
  else if (t < CUE.anomalyScan[1]) ax = lerp(WAVE.x0 + 10, CUE.scanOvershootX, progW(t, CUE.anomalyScan, ease.inOutSine));
  else ax = lerp(CUE.scanOvershootX, 396, progW(t, CUE.anomalyBack, ease.inOutCubic));
  const ayCurve = curveY(ax);
  const ay = t < CUE.anomalyIn[1] ? lerp(ayCurve - 110, ayCurve, progW(t, CUE.anomalyIn, ease.outBack)) : ayCurve;
  const skid = bump(t, CUE.anomalyScan[1] - 0.05, CUE.anomalyScan[1] + 0.25);
  const ar =
    12 +
    7 * bump(t, CUE.anomalyPulse[0], CUE.anomalyPulse[0] + 0.28) +
    5 * bump(t, CUE.anomalyPulse[0] + 0.28, CUE.anomalyPulse[1]);
  const spin = (Math.min(Math.max(t, CUE.anomalyIn[0]), CUE.anomalyPulse[0]) - CUE.anomalyIn[0]) * 330 - 90;
  const flag = progW(t, CUE.anomalyFlag, ease.inOutSine);
  const scanLineO = fade(t, CUE.anomalyScan[0], CUE.anomalyScan[0] + 0.25, CUE.anomalyBack[1], CUE.anomalyBack[1] + 0.25) * 0.4;

  // Beat 3 · Policy enforcement — a crisp frame that hops from tool call to
  // tool call, stamping each, hesitates at the boundary, then frames the crossing.
  const resolvePolicy = (id) => (id === 'EDGE' ? POLICY_EDGE : tgt(id));
  const pp = hopper(t, POLICY_START, CUE.policyHops, resolvePolicy);
  let stamp = 0;
  for (const h of CUE.policyHops) if (!h.noStamp) stamp += bump(t, h.at[1] + 0.02, h.at[1] + 0.22);
  const tilt = -9 * bump(t, ...CUE.policyTilt);
  const expand = progW(t, CUE.policyExpand, ease.outBack);
  const release = progW(t, CUE.policyRelease, ease.inOutCubic);
  const frameOpen = expand * (1 - release);
  const policyX = lerp(pp.x, 503, frameOpen);
  const policyW = lerp(26, 84, frameOpen);
  const policyH = lerp(26, 38, frameOpen);
  const policyO = fade(t, ...CUE.policyIn);
  const policyColor = mix(C.lavender, C.amber, progW(t, CUE.policyExpand) * (1 - release * 0.6));
  const crossingO = progW(t, CUE.policyExpand, ease.inOutSine);

  // Beat 3 · Audit & traceability — waits patiently, receives the hand-off,
  // then walks the evidence backwards to the origin of the execution path.
  const auditO = fade(t, CUE.auditIn[0], CUE.auditIn[0] + 0.3);
  let au;
  let traceFrac = 0;
  const waiting = t >= CUE.auditIn[1] && t < CUE.auditToStart[0];
  if (t < CUE.auditIn[1]) {
    const p = progW(t, CUE.auditIn, ease.outBack);
    au = P(lerp(760, AUDIT_PARK.x, p), lerp(600, AUDIT_PARK.y, p));
  } else if (t < CUE.auditTrace[0][0]) {
    const p = progW(t, CUE.auditToStart, ease.inOutCubic);
    const bob = waiting ? 2.2 * Math.sin((t - CUE.auditIn[1]) * 3.4) : 0;
    au = P(lerp(AUDIT_PARK.x, tgt('U5').x, p), lerp(AUDIT_PARK.y + bob, tgt('U5').y, p));
  } else {
    const segs = CUE.auditTrace;
    const cum = AUDIT_TRACK.cum;
    let d = cum[cum.length - 1];
    for (let i = 0; i < segs.length; i++) {
      if (t < segs[i][1]) {
        const local = t < segs[i][0] ? 0 : progW(t, segs[i], ease.inOutCubic);
        d = cum[i] + (cum[i + 1] - cum[i]) * local;
        break;
      }
    }
    traceFrac = d / AUDIT_TRACK.total;
    const a = AUDIT_TRACK.at(traceFrac);
    au = P(a.x, a.y);
  }
  const auditRot = 45 + (waiting ? 7 * Math.sin((t - CUE.auditIn[1]) * 1.7) : 0);
  const auditFlash = 1 + 0.45 * bump(t, CUE.handoff[1] - 0.12, CUE.handoff[1] + 0.18);
  const provenance = progW(t, CUE.provenance, ease.outBack);
  const tagQ = progW(t, CUE.tagReturn, ease.inOutCubic);
  const trailO = t < CUE.tagReturn[0] ? 0.9 : lerp(0.9, 0.3, tagQ);
  const handoffDraw = prog(t, CUE.handoff[0], CUE.handoff[0] + 0.22, ease.inOutSine);
  const handoffDot = prog(t, CUE.handoff[0] + 0.05, CUE.handoff[1], ease.inOutCubic);
  const handoffO = fade(t, CUE.handoff[0], CUE.handoff[0] + 0.1, 13.6, 14.0);

  const instDim = lerp(1, 0.38, progW(t, CUE.instrumentsDim, ease.inOutSine));

  // Beat 4 · verification frame
  const vIn = progW(t, CUE.verifyIn, ease.outCubic);
  const vOk = fade(t, CUE.verifyOk[0], CUE.verifyOk[0] + 0.1, CUE.verifyOk[1] - 0.3, CUE.verifyOk[1]);
  const vMissing = fade(t, CUE.verifyMissing[0], CUE.verifyMissing[0] + 0.2, CUE.verifyMissing[1] - 0.4, CUE.verifyMissing[1]);
  const vBase = mix(C.faint, C.steel, 0.55);
  const vRight = mix(vBase, C.sage, vOk);
  const vLeft = mix(mix(vBase, C.sage, vOk), C.amber, vMissing);
  const vSlide = (1 - vIn) * 16;
  const vDim = lerp(1, 0.55, prog(t, 19.0, 20.0));

  // F1 · policy + audit finding → supported
  const f1 = (() => {
    const birth = progW(t, CUE.f1Birth, ease.outBack);
    let x = 503;
    let y = 506;
    let w = 24;
    let rot = 0;
    if (t >= CUE.f1Travel[0]) {
      const q = progW(t, CUE.f1Travel, ease.inOutCubic);
      const a = F1_TRAVEL.at(q);
      x = a.x;
      y = a.y;
      w = lerp(24, 52, q);
      rot = lerp(0, 13, q);
    }
    if (t >= CUE.f1Lock[0]) {
      const q = progW(t, CUE.f1Lock, ease.outBack);
      w = lerp(52, VERIFY.half * 2, q);
      rot = lerp(13, 0, q);
    }
    if (t >= CUE.f1Exit[0]) {
      const q = progW(t, CUE.f1Exit, ease.inOutCubic);
      x = lerp(VERIFY.x, F1_REST.x, q);
      y = lerp(VERIFY.y, F1_REST.y, q);
      w = lerp(VERIFY.half * 2, 22, q);
    }
    let h = w;
    let rx = 3;
    let fill = C.bg;
    let fillOpacity = 0.85;
    let strokeW = sw;
    if (t >= CUE.f1ToArchive[0]) {
      const a = F1_TO_ARCHIVE.at(progW(t, CUE.f1ToArchive, ease.inOutCubic));
      x = a.x;
      y = a.y;
    }
    if (t >= CUE.f1Morph[0]) {
      const q = progW(t, CUE.f1Morph, ease.inOutCubic);
      w = lerp(22, ARCHIVE.widths[2], q);
      h = lerp(22, 2.4 * k, q);
      rx = lerp(3, 1.2, q);
      x = ARCHIVE.x + w / 2;
      fill = mix(C.bg, C.sage, q);
      fillOpacity = lerp(0.85, 1, q);
      strokeW = lerp(sw, 0.01, q);
    }
    const stroke = mix(C.lavender, C.sage, progW(t, CUE.f1Supported, ease.inOutSine));
    return { x, y, w, h, rx, rot, stroke, fill, fillOpacity, sw: strokeW, scale: birth, opacity: t >= CUE.f1Birth[0] ? 1 : 0 };
  })();

  // provenance tag: rides back along the audit trail and docks on F1's corner
  const tag = (() => {
    if (t < CUE.tagReturn[0]) return null;
    const a = TAG_TRACK.at(tagQ);
    const rad = (f1.rot * Math.PI) / 180;
    const ox = f1.w / 2;
    const oy = -f1.h / 2;
    const corner = P(f1.x + ox * Math.cos(rad) - oy * Math.sin(rad), f1.y + ox * Math.sin(rad) + oy * Math.cos(rad));
    const dock = prog(t, CUE.tagReturn[1] - 0.15, CUE.tagReturn[1] + 0.05, ease.inOutCubic);
    return {
      x: lerp(a.x, corner.x, dock),
      y: lerp(a.y, corner.y, dock),
      o: 1 - prog(t, CUE.f1Morph[0] - 0.1, CUE.f1Morph[0] + 0.15, ease.linear),
      color: mix(C.lavender, C.sage, progW(t, CUE.f1Supported, ease.inOutSine)),
    };
  })();

  // F2 · anomaly finding → unresolved (context missing)
  const f2 = (() => {
    const birth = progW(t, CUE.f2Birth, ease.outBack);
    const born = P(396, curveY(396));
    let x = born.x;
    let y = born.y;
    let w = 24;
    let rot = 0;
    let rx = 12;
    if (t >= CUE.f2Travel[0]) {
      const q = progW(t, CUE.f2Travel, ease.inOutCubic);
      // quadratic arc over the waveform to the waiting spot beside the check
      const u = q;
      x = (1 - u) * (1 - u) * born.x + 2 * (1 - u) * u * 560 + u * u * F2_TRAVEL_END.x;
      y = (1 - u) * (1 - u) * born.y + 2 * (1 - u) * u * 300 + u * u * F2_TRAVEL_END.y;
      rx = lerp(12, 3, q);
    }
    if (t >= CUE.f2Travel[1] && t < CUE.f2Enter[0]) {
      // impatient little wiggle while queued
      const tt = t - CUE.f2Travel[1];
      rot = 7 * Math.sin(tt * 9) * Math.min(1, tt * 3);
      y += -1.6 * Math.abs(Math.sin(tt * 4.5));
    }
    if (t >= CUE.f2Enter[0]) {
      const q = progW(t, CUE.f2Enter, ease.inOutCubic);
      x = lerp(QUEUE.x, VERIFY.x, q);
      y = lerp(QUEUE.y, VERIFY.y, q);
      w = lerp(24, 58, q);
      rot = lerp(0, 22, q);
    }
    const alignRot = (tt) => 9 + 13 * Math.exp(-5 * tt) * Math.cos(14 * tt);
    if (t >= CUE.f2Align[0]) {
      const tt = t - CUE.f2Align[0];
      rot = alignRot(Math.min(tt, CUE.f2Align[1] - CUE.f2Align[0]));
      w = lerp(58, 61, progW(t, CUE.f2Align));
    }
    if (t >= CUE.f2Exit[0]) {
      const q = progW(t, CUE.f2Exit, ease.inOutCubic);
      x = lerp(VERIFY.x, F2_REST.x, q);
      y = lerp(VERIFY.y, F2_REST.y, q);
      w = lerp(61, 22, q);
      rot = lerp(alignRot(CUE.f2Align[1] - CUE.f2Align[0]), 9, q);
    }
    const stroke = mix(C.lavender, C.amber, progW(t, CUE.f2Unresolved, ease.inOutSine));
    const gap = lerp(0, 0.16, prog(t, CUE.f2Travel[0], CUE.f2Travel[1]));
    return { x, y, w, h: w, rx, rot, stroke, gap, scale: birth, opacity: t >= CUE.f2Birth[0] ? lerp(1, 0.75, prog(t, 22.2, 23)) : 0 };
  })();

  // Beat 5 · governance
  const govIn = progW(t, CUE.govIn, ease.outBack);
  const linkF1 = progW(t, CUE.linkF1, ease.inOutSine);
  const linkF2 = progW(t, CUE.linkF2, ease.inOutSine);
  const authority = progW(t, CUE.authority, ease.inOutCubic);
  const pRequest = progW(t, CUE.request, ease.inOutSine);
  const reqHead = REQUEST_TRACK.at(pRequest);
  const ghostO = progW(t, CUE.ghostIn, ease.inOutSine);
  const pRecord = progW(t, CUE.recordLine, ease.inOutSine);
  const govLabelO = fade(t, CUE.govIn[1], CUE.govIn[1] + 0.5) * 0.85;

  // Beat 6 · memory
  const records = [
    { color: C.teal, s: CUE.records[0] },
    { color: C.lavender, s: CUE.records[1] },
    null,
    { color: C.amber, s: CUE.records[3], dashed: true },
  ];
  const frameP = progW(t, CUE.archiveFrame, ease.inOutCubic);
  const pMemory = progW(t, CUE.memory, ease.inOutSine);
  const memHead = MEMORY_TRACK.at(pMemory);
  const echo = clamp((t - CUE.agentEcho[0]) / (CUE.agentEcho[1] - CUE.agentEcho[0]));
  const nextQ = progW(t, CUE.nextEvent, ease.outCubic);

  // Agent
  const agentIn = progW(t, CUE.agentIn, ease.outBack);
  const agentR = 7.5 + 0.6 * Math.sin(t * 2.2);
  const agentGlow = bump(t, CUE.agentEcho[0], CUE.agentEcho[1]);

  const global = 1 - progW(t, CUE.loopFade, ease.inOutSine);

  return (
    <g opacity={global}>
      <defs>
        <linearGradient id="ssa-memory" gradientUnits="userSpaceOnUse" x1={ARCHIVE.x + 32} y1="0" x2={AGENT.x} y2="0">
          <stop offset="0" stopColor={C.sage} />
          <stop offset="1" stopColor={C.teal} />
        </linearGradient>
        <radialGradient id="ssa-glow" cx="50%" cy="50%" r="50%">
          <stop offset="0" stopColor={C.teal} stopOpacity="0.35" />
          <stop offset="1" stopColor={C.teal} stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* ── memory loop (under everything) ── */}
      {pMemory > 0 && (
        <g>
          <path d={MEMORY_TRACK.d(0, pMemory)} fill="none" stroke="url(#ssa-memory)" strokeWidth={thin} opacity={0.75} strokeLinecap="round" />
          {pMemory < 1 && <circle cx={memHead.x} cy={memHead.y} r={2.4 * k} fill={mix(C.sage, C.teal, pMemory)} />}
        </g>
      )}

      {/* ── evidence: the three signals ── */}
      <g opacity={evidenceDim}>
        <path d={LANE_A_TRACK.d(0, pLaneA)} fill="none" stroke={C.teal} strokeWidth={sw} strokeLinejoin="round" strokeLinecap="round" opacity={0.85} />
        <path d={waveTrack.d(0, pWave)} fill="none" stroke={C.teal} strokeWidth={sw} strokeLinejoin="round" strokeLinecap="round" opacity={0.85} />
        {flag > 0 && (
          <path d={spikeTrack.d(0, 1)} fill="none" stroke={C.amber} strokeWidth={sw * 1.25} strokeLinecap="round" opacity={flag} />
        )}
        <path d={LANE_C_TRACK.d(0, pLaneC)} fill="none" stroke={C.teal} strokeWidth={sw} strokeLinejoin="round" strokeLinecap="round" opacity={0.85} />
        {crossingO > 0 && (
          <path d={CROSSING_TRACK.d(0, 1)} fill="none" stroke={C.amber} strokeWidth={sw * 1.25} strokeLinecap="round" opacity={crossingO} />
        )}
        {pBoundary > 0 && (
          <line
            x1={BOUNDARY.x}
            x2={BOUNDARY.x}
            y1={BOUNDARY.y0}
            y2={lerp(BOUNDARY.y0, BOUNDARY.y1, pBoundary)}
            stroke={mix(C.steel, C.amber, crossingO * 0.8)}
            strokeWidth={thin}
            strokeDasharray={`${3 * k} ${4 * k}`}
            opacity={0.75}
          />
        )}
        {pShared > 0 && (
          <path d={SHARED_TRACK.d(0, pShared)} fill="none" stroke={C.teal} strokeWidth={thin} strokeDasharray={`${1 * k} ${5 * k}`} strokeLinecap="round" opacity={0.7} />
        )}
        {LANE_LABELS.map((l) => (
          <Label key={l.text} x={l.x} y={l.y} fs={fs} opacity={laneLabelO} color={C.muted}>
            {l.text}
          </Label>
        ))}
        {/* policy stamps */}
        {CUE.policyHops.slice(0, 4).map((h) => {
          const p = tgt(h.to);
          return <Check key={h.to} x={p.x} y={p.y + 17} k={k} color={C.sage} opacity={prog(t, h.at[1] + 0.12, h.at[1] + 0.35) * 0.9} />;
        })}
      </g>

      {/* audit trail (provenance) */}
      {traceFrac > 0 && (
        <path d={AUDIT_TRACK.d(0, traceFrac)} fill="none" stroke={C.lavender} strokeWidth={sw * 1.3} strokeDasharray={`${2.5 * k} ${3 * k}`} strokeLinecap="round" opacity={trailO * evidenceDim} />
      )}

      {/* COP → COP hand-off */}
      {handoffO > 0 && (
        <g opacity={handoffO}>
          <path d={HANDOFF_TRACK.d(0, handoffDraw)} fill="none" stroke={C.lavender} strokeWidth={thin} strokeDasharray={`${1 * k} ${4 * k}`} strokeLinecap="round" />
          {handoffDot > 0 && handoffDot < 1 && (
            <circle cx={HANDOFF_TRACK.at(handoffDot).x} cy={HANDOFF_TRACK.at(handoffDot).y} r={2.6 * k} fill={C.lavender} />
          )}
        </g>
      )}

      {/* ── events ── */}
      <g opacity={evidenceDim}>
        {EVENTS.map((e) => {
          if (t < e.spawn) return null;
          const p = pos[e.id];
          const g = ease.outBack(clamp((t - e.spawn) / 0.45));
          return <circle key={e.id} cx={p.x} cy={p.y} r={Math.max(0, e.r * k * g)} fill={C.teal} />;
        })}
        {provenance > 0 && (
          <circle cx={tgt('S1').x} cy={tgt('S1').y} r={Math.max(0, lerp(4, 9.5, provenance)) * k} fill="none" stroke={C.lavender} strokeWidth={thin} opacity={lerp(0, 0.9, Math.min(1, provenance))} />
        )}
      </g>

      {/* emission ripples at the agent */}
      {EVENTS.map((e) => {
        const p = (t - e.spawn) / 0.7;
        if (p < 0 || p > 1) return null;
        return <circle key={`rip-${e.id}`} cx={AGENT.x} cy={AGENT.y} r={(8 + 14 * p) * k} fill="none" stroke={C.teal} strokeWidth={thin} opacity={0.45 * (1 - p)} />;
      })}

      {/* ── agent ── */}
      <g transform={`translate(${AGENT.x} ${AGENT.y}) scale(${Math.max(0, agentIn)})`}>
        <circle r={34 * (0.6 + 0.4 * agentGlow)} fill="url(#ssa-glow)" opacity={0.25 + 0.75 * agentGlow} />
        <circle r={agentR * k} fill={C.bg} stroke={C.teal} strokeWidth={sw} />
        <circle r={2 * k} fill={C.teal} />
      </g>
      {echo > 0 && echo < 1 && (
        <circle cx={AGENT.x} cy={AGENT.y} r={(9 + 20 * echo) * k} fill="none" stroke={C.sage} strokeWidth={thin} opacity={0.6 * (1 - echo)} />
      )}
      <Label x={AGENT.x} y={AGENT.y + 30 * Math.max(1, fs * 0.9)} anchor="middle" fs={fs} opacity={fade(t, ...CUE.agentLabel) * 0.75} color={C.muted}>
        agent
      </Label>
      {nextQ > 0 && (
        <circle
          cx={lerp(AGENT.x, NEXT_EVENT.x, nextQ) + 3 * Math.sin(t * 0.8)}
          cy={lerp(AGENT.y, NEXT_EVENT.y, nextQ) + 2 * Math.cos(t * 0.7)}
          r={3.2 * k * ease.outBack(clamp(nextQ * 2))}
          fill={C.teal}
          opacity={0.9}
        />
      )}

      {/* ── COP instruments ── */}
      <g opacity={instDim}>
        {/* Anomaly detection */}
        {anomalyO > 0 && (
          <g opacity={anomalyO}>
            {scanLineO > 0 && (
              <line x1={ax} x2={ax} y1={ay + ar * k} y2={RUG_Y - 6} stroke={C.lavender} strokeWidth={thin} opacity={scanLineO} />
            )}
            <g transform={`translate(${ax} ${ay}) scale(${1 + 0.18 * skid} ${1 - 0.12 * skid})`}>
              <circle r={ar * k} fill="none" stroke={C.lavender} strokeWidth={sw} />
              <line
                x1={0}
                y1={-(ar - 3.5) * k}
                x2={0}
                y2={-(ar + 4) * k}
                stroke={mix(C.lavender, C.amber, flag)}
                strokeWidth={sw * 1.2}
                strokeLinecap="round"
                transform={`rotate(${spin + 90})`}
              />
            </g>
            <Label x={ax} y={ay - 26 * Math.max(1, fs * 0.85)} anchor="middle" fs={fs} opacity={fade(t, 9.3, 9.8) * (1 - prog(t, 16.2, 16.8))} color={C.lavender}>
              {INSTRUMENT_LABELS.anomaly}
            </Label>
          </g>
        )}

        {/* Policy enforcement */}
        {policyO > 0 && (
          <g opacity={policyO}>
            <Brackets x={policyX} y={pp.y} w={policyW} h={policyH} arm={7} color={policyColor} sw={sw} rot={tilt} scale={1 - 0.16 * stamp} />
            <Label x={policyX} y={pp.y + policyH / 2 + 18 * Math.max(1, fs * 0.85)} anchor="middle" fs={fs} opacity={fade(t, 9.7, 10.2) * (1 - prog(t, 16.2, 16.8))} color={C.lavender}>
              {INSTRUMENT_LABELS.policy}
            </Label>
          </g>
        )}

        {/* Audit & traceability */}
        {auditO > 0 && (
          <g opacity={auditO}>
            <rect
              x={-5 * k}
              y={-5 * k}
              width={10 * k}
              height={10 * k}
              fill={C.bg}
              stroke={C.lavender}
              strokeWidth={sw}
              transform={`translate(${au.x} ${au.y}) rotate(${auditRot}) scale(${auditFlash})`}
            />
            <Label x={AUDIT_PARK.x - 16} y={AUDIT_PARK.y + 26 * Math.max(1, fs * 0.85)} anchor="middle" fs={fs} opacity={fade(t, 10.1, 10.6, 13.3, 13.6)} color={C.lavender}>
              {INSTRUMENT_LABELS.audit}
            </Label>
            <Label x={tgt('S1').x - 10} y={tgt('S1').y + 30 * Math.max(1, fs * 0.8)} fs={fs} opacity={fade(t, 15.0, 15.4, 16.2, 16.8)} color={C.lavender}>
              {INSTRUMENT_LABELS.audit}
            </Label>
          </g>
        )}
      </g>

      {/* ── verification ── */}
      {vIn > 0 && (
        <g opacity={vIn * vDim}>
          <rect x={VERIFY.x - VERIFY.half} y={VERIFY.y - VERIFY.half} width={VERIFY.half * 2} height={VERIFY.half * 2} fill="none" stroke={C.faint} strokeWidth={thin} />
          {/* left & right bracket pairs slide in from outside */}
          <path
            d={`M${-VERIFY.half} ${-VERIFY.half + 10}V${-VERIFY.half}H${-VERIFY.half + 10}M${-VERIFY.half + 10} ${VERIFY.half}H${-VERIFY.half}V${VERIFY.half - 10}`}
            transform={`translate(${VERIFY.x - vSlide} ${VERIFY.y})`}
            fill="none"
            stroke={vLeft}
            strokeWidth={sw * 1.15}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d={`M${VERIFY.half - 10} ${-VERIFY.half}H${VERIFY.half}V${-VERIFY.half + 10}M${VERIFY.half} ${VERIFY.half - 10}V${VERIFY.half}H${VERIFY.half - 10}`}
            transform={`translate(${VERIFY.x + vSlide} ${VERIFY.y})`}
            fill="none"
            stroke={vRight}
            strokeWidth={sw * 1.15}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <Label x={VERIFY.x} y={VERIFY.y + VERIFY.half + 24 * Math.max(1, fs * 0.85)} anchor="middle" fs={fs} opacity={fade(t, 15.0, 15.5) * 0.9}>
            independent check
          </Label>
        </g>
      )}

      {/* ── governance ── */}
      {govIn > 0 && (
        <g>
          {linkF1 > 0 && (
            <path d={track([F1_REST, GOV]).d(0, linkF1)} stroke={C.sage} strokeWidth={thin} opacity={0.8 * (1 - prog(t, CUE.f1ToArchive[0], CUE.f1ToArchive[0] + 0.4))} fill="none" />
          )}
          {linkF2 > 0 && <path d={track([F2_REST, GOV]).d(0, linkF2)} stroke={C.amber} strokeWidth={thin} opacity={0.75} fill="none" />}
          {pRecord > 0 && <path d={RECORD_TRACK.d(0, pRecord)} stroke={C.sage} strokeWidth={thin} opacity={0.8} fill="none" />}
          {pRequest > 0 && (
            <>
              <path d={REQUEST_TRACK.d(0, pRequest)} fill="none" stroke={C.amber} strokeWidth={thin} strokeLinecap="round" opacity={0.9} />
              {pRequest < 1 && <circle cx={reqHead.x} cy={reqHead.y} r={2.6 * k} fill={C.amber} />}
            </>
          )}
          <g transform={`translate(${GOV.x} ${GOV.y}) scale(${Math.max(0, govIn)})`}>
            <circle r={9 * k} fill={C.bg} stroke={C.steel} strokeWidth={sw} />
            <circle r={2.6 * k} fill={mix(C.steel, C.ink, authority)} />
          </g>
          {authority > 0 && <path d={AUTHORITY_TRACK.d(0, authority)} fill="none" stroke={C.lavender} strokeWidth={thin} opacity={0.75} />}
          <Label x={GOV.x + 16} y={GOV.y + 37 * Math.max(1, fs * 0.8)} fs={fs} opacity={govLabelO}>
            governance
          </Label>
        </g>
      )}

      {/* missing evidence source: requested, not fabricated */}
      {ghostO > 0 && (
        <g opacity={ghostO}>
          <circle cx={GHOST.x} cy={GHOST.y} r={7 * k} fill={C.bg} stroke={C.amber} strokeWidth={thin} strokeDasharray={`${2 * k} ${2.6 * k}`} />
          {[0, 0.5].map((off) => {
            const ph = ((t - CUE.ghostIn[1] + off * 1.6) / 1.6) % 1;
            if (t < CUE.ghostIn[1] || ph < 0) return null;
            return <circle key={off} cx={GHOST.x} cy={GHOST.y} r={(7 + 12 * ph) * k} fill="none" stroke={C.amber} strokeWidth={thin * 0.8} opacity={0.4 * (1 - ph)} />;
          })}
          <Label x={GHOST.x + 18} y={GHOST.y - 12} fs={fs} opacity={fade(t, ...CUE.ghostLabel) * 0.9} color={C.amber}>
            context requested
          </Label>
        </g>
      )}

      {/* ── archive (memory) ── */}
      <g>
        {records.map((r, i) => {
          if (!r) return null;
          const q = prog(t, r.s, r.s + CUE.recordSlide, ease.inOutCubic);
          if (q <= 0) return null;
          const w = ARCHIVE.widths[i] * q;
          const x0 = lerp(GOV.x + 10, ARCHIVE.x, q);
          return (
            <line
              key={i}
              x1={x0}
              x2={x0 + w}
              y1={ARCHIVE.rows[i]}
              y2={ARCHIVE.rows[i]}
              stroke={r.color}
              strokeWidth={2.4 * k}
              strokeLinecap="round"
              strokeDasharray={r.dashed ? `${4 * k} ${4 * k}` : undefined}
              opacity={q}
            />
          );
        })}
        {frameP > 0 && (
          <g opacity={frameP * 0.8} stroke={C.steel} strokeWidth={thin} fill="none" strokeLinecap="round">
            <path d={`M${ARCHIVE.x - 8} ${lerp(330, 300, frameP)} V${lerp(330, 360, frameP)}`} />
            <path d={`M${ARCHIVE.x + 72} ${lerp(330, 300, frameP)} V${lerp(330, 360, frameP)}`} />
            <path d={`M${ARCHIVE.x - 8} 360 H${lerp(ARCHIVE.x + 32, ARCHIVE.x + 72, frameP)}`} opacity={frameP} />
            <path d={`M${ARCHIVE.x + 72} 360 H${lerp(ARCHIVE.x + 32, ARCHIVE.x - 8, frameP)}`} opacity={frameP} />
          </g>
        )}
        <Label x={ARCHIVE.x + 32} y={290} anchor="middle" fs={fs} opacity={fade(t, 22.7, 23.3) * 0.85}>
          memory
        </Label>
      </g>

      {/* ── findings (on top) ── */}
      <Token {...f2} sw={sw} />
      <Token {...f1} />
      {tag && tag.o > 0 && (
        <rect
          x={-3.6 * k}
          y={-3.6 * k}
          width={7.2 * k}
          height={7.2 * k}
          fill={C.bg}
          stroke={tag.color}
          strokeWidth={thin}
          opacity={tag.o}
          transform={`translate(${tag.x} ${tag.y}) rotate(45)`}
        />
      )}
    </g>
  );
}
