// ─────────────────────────────────────────────────────────────────────────────
// Project Signal · "When data learns to speak"
// All timing (seconds) and geometry (SVG user units) for the sequence lives here.
// Captions are kept separate from geometry so a voiceover track can later be
// aligned to CAPTIONS without touching the choreography.
// ─────────────────────────────────────────────────────────────────────────────
import { P } from './timeline';

export const DURATION = 27.6;

/** Desktop frame (16:9). Compact (phone) frame is narrower and uses a camera. */
export const VIEW = { x: 0, y: 25, w: 1200, h: 675 };
export const COMPACT = { breakpoint: 640, aspectW: 660, aspectH: 675, cy: 352 };

export const COLORS = {
  bg: '#0A1324',
  bgGlow: '#101D36',
  teal: '#5FD3C4',
  lavender: '#B9ACF4',
  amber: '#F1B66C',
  sage: '#A6CF9C',
  ink: '#DCE3EE',
  steel: '#9AA6BC',
  muted: '#64738F',
  faint: '#26344F',
};

export const BEATS = [
  { id: 'activity', label: 'Activity', start: 0, end: 4, still: 3.9 },
  { id: 'evidence', label: 'Evidence', start: 4, end: 9, still: 8.9 },
  { id: 'cops', label: 'COPs', start: 9, end: 15, still: 14.99 },
  { id: 'verify', label: 'Verification', start: 15, end: 18, still: 18.0 },
  { id: 'response', label: 'Response', start: 18, end: 22, still: 21.95 },
  { id: 'memory', label: 'Memory', start: 22, end: DURATION, still: 26.4 },
];

export const CAPTIONS = [
  { id: 'c1', start: 0.6, end: 3.9, text: 'An agent is working.' },
  { id: 'c2', start: 4.6, end: 8.9, text: 'Activity becomes evidence.' },
  { id: 'c3', start: 9.6, end: 14.9, text: 'Different questions. Shared evidence.' },
  { id: 'c4', start: 15.2, end: 18.1, text: 'Conclusions are checked.' },
  { id: 'c5', start: 18.4, end: 22.1, text: 'A justified next step.' },
  { id: 'c6', start: 23.2, end: 27.3, text: 'From agent activity to accountable action.', final: true },
];

// ── Places ──────────────────────────────────────────────────────────────────
export const AGENT = P(90, 337);
export const WAVE = { x0: 140, x1: 600, base: 384, h: 14, bw: 12, pow: 1.5, spike: [360, 432] };
export const RUG_Y = 400;
export const BOUNDARY = { x: 476, y0: 462, y1: 536 };
export const VERIFY = { x: 780, y: 337, half: 32 };
export const GOV = P(975, 337);
export const ARCHIVE = { x: 1065, rows: [312, 324, 336, 348], widths: [58, 44, 64, 30] };
export const GHOST = P(396, 444);
export const AUDIT_PARK = P(616, 436);
export const POLICY_START = P(100, 592);
export const POLICY_EDGE = P(461, 500);
export const QUEUE = P(688, 432);
export const F1_REST = P(900, 262);
export const F2_REST = P(900, 405);
export const NEXT_EVENT = P(172, 286);

export const LANE_LABELS = [
  { text: 'execution path', x: 140, y: 150 },
  { text: 'tests & retries', x: 140, y: 336 },
  { text: 'tool calls', x: 140, y: 466 },
];

export const INSTRUMENT_LABELS = {
  anomaly: 'anomaly detection',
  policy: 'policy enforcement',
  audit: 'audit & traceability',
};

// ── Events ──────────────────────────────────────────────────────────────────
// Each dot is one event emitted by the agent. It keeps its identity for the
// whole film: born at the agent, wandering at `scatter`, then settling at
// `target` inside the signal it contributes to.
//   lane A = execution steps, B = test runs & retries, C = tool calls.
// S5 and U5 are the same operation seen twice (a step that is also the tool
// call crossing the policy boundary) — the dotted "shared" thread joins them.
const RAW_EVENTS = [
  ['S1', 'A', 0.3, [232, 298], [150, 200]],
  ['B1', 'B', 0.75, [318, 424], [180, RUG_Y]],
  ['U1', 'C', 1.05, [204, 478], [170, 510]],
  ['S2', 'A', 1.4, [402, 252], [240, 176]],
  ['S3', 'A', 1.6, [352, 362], [330, 206]],
  ['B2', 'B', 1.85, [468, 472], [255, RUG_Y]],
  ['U2', 'C', 2.05, [286, 548], [262, 488]],
  ['B8', 'B', 2.15, [176, 214], [560, RUG_Y]],
  ['S4', 'A', 2.25, [522, 328], [420, 180]],
  ['B3', 'B', 2.48, [566, 214], [380, RUG_Y]],
  ['B4', 'B', 2.6, [612, 404], [390, RUG_Y]],
  ['B5', 'B', 2.72, [640, 300], [400, RUG_Y]],
  ['B6', 'B', 2.84, [596, 500], [410, RUG_Y]],
  ['U3', 'C', 3.0, [432, 566], [352, 514]],
  ['S5', 'A', 3.16, [676, 222], [510, 202]],
  ['U4', 'C', 3.3, [690, 470], [432, 494]],
  ['B7', 'B', 3.45, [500, 142], [488, RUG_Y]],
  ['S6', 'A', 3.6, [334, 150], [592, 186]],
  ['U5', 'C', 3.76, [668, 372], [530, 506]],
];

const LANE_R = { A: 3.6, B: 2.8, C: 3.2 };
const MIGRATE_START = { A: 4.0, B: 4.3, C: 4.6 };

export const EVENTS = RAW_EVENTS.map(([id, lane, spawn, s, tg], i) => ({
  id,
  lane,
  spawn,
  scatter: P(s[0], s[1]),
  target: P(tg[0], tg[1]),
  r: LANE_R[lane],
  phase: i * 1.37,
  spawnArc: ((i * 37) % 60) - 30,
  migrateArc: ((i * 53) % 50) - 25,
}));
// migration order follows the final left-to-right reading order inside a lane
for (const lane of ['A', 'B', 'C']) {
  EVENTS.filter((e) => e.lane === lane)
    .sort((a, b) => a.target.x - b.target.x)
    .forEach((e, k) => (e.migrate = MIGRATE_START[lane] + k * 0.07));
}
export const EVENT = Object.fromEntries(EVENTS.map((e) => [e.id, e]));
export const LANE_A = ['S1', 'S2', 'S3', 'S4', 'S5', 'S6'];
export const LANE_C = ['U1', 'U2', 'U3', 'U4', 'U5'];
export const AUDIT_ROUTE = ['U5', 'S5', 'S4', 'S3', 'S2', 'S1'];

// ── Cues (seconds) ──────────────────────────────────────────────────────────
export const CUE = {
  // Beat 1 · activity
  agentIn: [0.05, 0.5],
  agentLabel: [0.3, 1.0],
  spawnTravel: 0.95,
  migrateDur: 1.5,

  // Beat 2 · meaning emerges
  laneA: [5.8, 6.9],
  waveDraw: [6.2, 7.2],
  waveAmp: [6.4, 7.6],
  laneC: [6.5, 7.5],
  boundary: [7.2, 7.9],
  shared: [7.7, 8.4],
  laneLabels: [7.5, 8.3],

  // Beat 3 · the COPs arrive
  anomalyIn: [9.0, 9.6],
  anomalyScan: [9.7, 11.0],
  scanOvershootX: 448,
  anomalyBack: [11.25, 11.65],
  anomalyPulse: [11.65, 12.2],
  anomalyFlag: [11.65, 12.1],
  policyIn: [9.4, 9.6],
  policyHops: [
    { to: 'U1', at: [9.55, 10.05] },
    { to: 'U2', at: [10.5, 10.78] },
    { to: 'U3', at: [10.98, 11.26] },
    { to: 'U4', at: [11.46, 11.74] },
    { to: 'EDGE', at: [11.95, 12.2], noStamp: true },
    { to: 'U5', at: [12.44, 12.7], noStamp: true },
  ],
  policyTilt: [12.2, 12.44],
  policyExpand: [12.74, 13.02],
  handoff: [12.95, 13.32],
  auditIn: [9.8, 10.4],
  auditToStart: [13.4, 13.75],
  auditTrace: [
    [13.8, 14.12],
    [14.16, 14.34],
    [14.38, 14.56],
    [14.6, 14.78],
    [14.82, 14.97],
  ],
  provenance: [14.96, 15.3],

  // Beat 4 · verification
  verifyIn: [14.7, 15.3],
  instrumentsDim: [15.5, 16.1],
  f1Birth: [15.25, 15.5],
  tagReturn: [15.35, 15.95],
  policyRelease: [15.5, 15.9],
  f1Travel: [16.0, 16.6],
  f1Lock: [16.6, 17.0],
  f1Supported: [16.9, 17.2],
  verifyOk: [16.95, 17.6],
  f1Exit: [17.25, 17.75],
  f2Birth: [15.3, 15.55],
  f2Travel: [15.55, 16.3],
  f2Enter: [17.15, 17.6],
  f2Align: [17.6, 18.15],
  f2Unresolved: [17.75, 18.05],
  verifyMissing: [17.75, 18.75],
  f2Exit: [18.15, 18.6],

  // Beat 5 · governance response
  govIn: [17.9, 18.35],
  linkF1: [18.4, 18.8],
  linkF2: [18.5, 18.9],
  authority: [18.9, 19.35],
  request: [19.35, 20.9],
  ghostIn: [20.75, 21.1],
  ghostLabel: [20.9, 21.4],
  recordLine: [20.0, 20.5],
  f1ToArchive: [20.55, 21.35],
  f1Morph: [21.35, 21.8],
  evidenceDim: [18.2, 19.0],

  // Beat 6 · memory
  records: [21.9, 22.05, null, 22.2],
  recordSlide: 0.45,
  archiveFrame: [22.5, 22.95],
  memory: [22.95, 24.55],
  agentEcho: [24.55, 25.25],
  nextEvent: [24.75, 26.0],
  loopFade: [27.0, 27.6],
};

/** Phone camera: the frame follows the action, then pulls back for the finale. */
export const CAMERA = [
  { t: 0, cx: 372, w: 660 },
  { t: 14.9, cx: 380, w: 660 },
  { t: 15.9, cx: 600, w: 700 },
  { t: 17.8, cx: 640, w: 720 },
  { t: 19.0, cx: 738, w: 770 },
  { t: 21.8, cx: 738, w: 770 },
  { t: 22.6, cx: 860, w: 720 },
  { t: 24.4, cx: 600, w: 1150 },
  { t: DURATION, cx: 600, w: 1150 },
];

export const A11Y_SUMMARY =
  'Animated explainer. Dots representing an AI coding agent\'s events gather into an execution path, a test-retry waveform and a tool-call trace. ' +
  'Three geometric instruments — anomaly detection, policy enforcement and audit traceability — investigate them, sharing evidence. ' +
  'Their findings pass an independent check: one is supported, one lacks context. Governance requests the missing context and records the supported finding, ' +
  'which becomes memory that loops back to future agent activity.';
