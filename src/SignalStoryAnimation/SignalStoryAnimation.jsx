import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, animate, motion, useMotionValue, useMotionValueEvent, useReducedMotion } from 'motion/react';
import Scene from './Scene';
import { A11Y_SUMMARY, BEATS, CAMERA, CAPTIONS, COMPACT, DURATION, VIEW } from './config';
import { keyframes } from './timeline';
import './styles.css';

const beatIndexAt = (t) => {
  const i = BEATS.findIndex((b) => t >= b.start && t < b.end);
  return i === -1 ? BEATS.length - 1 : i;
};

/**
 * <SignalStoryAnimation />
 * A ~25 s choreographed explainer: agent activity → evidence → COPs →
 * verification → governance response → memory.
 *
 * Props
 *  autoPlay      start when scrolled into view (default true)
 *  loop          restart after the final hold (default true)
 *  showControls  play / pause / replay / progress (default true)
 *  showCaptions  on-screen captions (default true) — keep off if a voiceover
 *                track supplies them; CAPTIONS in config.js is the shared script
 *  reducedMotion 'system' | 'on' | 'off'   (default 'system')
 */
export default function SignalStoryAnimation({
  autoPlay = true,
  loop = true,
  showControls = true,
  showCaptions = true,
  reducedMotion = 'system',
  className = '',
}) {
  const rootRef = useRef(null);
  const time = useMotionValue(0);
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [compact, setCompact] = useState(false);
  const systemReduced = useReducedMotion();
  const [rmOverride, setRmOverride] = useState(reducedMotion);
  const reduced = rmOverride === 'system' ? !!systemReduced : rmOverride === 'on';

  const ctrl = useRef(null);
  const userPaused = useRef(false);
  const loopRef = useRef(loop);
  loopRef.current = loop;

  useMotionValueEvent(time, 'change', (v) => setT(v));

  // ── clock (Motion drives a single linear motion value) ──
  const startRef = useRef(null);
  const start = useCallback(() => {
    ctrl.current?.stop();
    let from = time.get();
    if (from >= DURATION - 0.01) {
      time.set(0);
      from = 0;
    }
    setPlaying(true);
    ctrl.current = animate(time, DURATION, {
      duration: DURATION - from,
      ease: 'linear',
      onComplete: () => {
        if (loopRef.current) {
          time.set(0);
          startRef.current();
        } else setPlaying(false);
      },
    });
  }, [time]);
  startRef.current = start;

  const pause = useCallback(() => {
    ctrl.current?.stop();
    ctrl.current = null;
    setPlaying(false);
  }, []);

  const toggle = () => {
    if (playing) {
      userPaused.current = true;
      pause();
    } else {
      userPaused.current = false;
      start();
    }
  };

  const replay = () => {
    userPaused.current = false;
    ctrl.current?.stop();
    time.set(0);
    start();
  };

  const seek = useCallback(
    (v) => {
      const was = !!ctrl.current;
      ctrl.current?.stop();
      time.set(Math.max(0, Math.min(DURATION - 0.001, v)));
      if (was) start();
    },
    [start, time],
  );

  useEffect(() => () => ctrl.current?.stop(), []);

  // ── play only while on screen ──
  useEffect(() => {
    const el = rootRef.current;
    if (!el || !autoPlay) return undefined;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting && entry.intersectionRatio > 0.35) {
          if (!ctrl.current && !userPaused.current) start();
        } else if (ctrl.current) {
          pause();
        }
      },
      { threshold: [0, 0.35, 0.6] },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [autoPlay, start, pause]);

  // ── responsive ──
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(([entry]) => setCompact(entry.contentRect.width < COMPACT.breakpoint));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // dev-only hook for automated checks
  useEffect(() => {
    if (import.meta.env.DEV) window.__signalStory = { seek, pause, play: start, get t() { return time.get(); } };
  }, [seek, pause, start, time]);

  // Reduced motion: the clock still advances, but the picture holds on one
  // composed still per beat and cross-fades between them — no travel, no pulses.
  const beat = beatIndexAt(t);
  const sceneT = reduced ? BEATS[beat].still : t;

  let viewBox = `${VIEW.x} ${VIEW.y} ${VIEW.w} ${VIEW.h}`;
  if (compact) {
    const cam = keyframes(sceneT, CAMERA);
    const h = cam.w * (COMPACT.aspectH / COMPACT.aspectW);
    viewBox = `${(cam.cx - cam.w / 2).toFixed(1)} ${(COMPACT.cy - h / 2).toFixed(1)} ${cam.w.toFixed(1)} ${h.toFixed(1)}`;
  }

  const caption = CAPTIONS.find((c) => t >= c.start && t < c.end) ||
    (reduced ? CAPTIONS.find((c) => c.start >= BEATS[beat].start && c.start < BEATS[beat].end) : null);

  return (
    <figure ref={rootRef} className={`ssa ${compact ? 'ssa--compact' : ''} ${className}`}>
      <div className="ssa-stage" style={{ aspectRatio: compact ? `${COMPACT.aspectW} / ${COMPACT.aspectH}` : `${VIEW.w} / ${VIEW.h}` }}>
        <svg viewBox={viewBox} role="img" aria-label={A11Y_SUMMARY} preserveAspectRatio="xMidYMid meet">
          <g key={reduced ? `still-${beat}` : 'live'} className={reduced ? 'ssa-still' : undefined}>
            <Scene t={sceneT} k={compact ? 1.3 : 1} fs={compact ? 1.4 : 1} />
          </g>
        </svg>
      </div>

      {showCaptions && (
        <figcaption className="ssa-caption" aria-live="polite">
          <AnimatePresence mode="wait">
            {caption && (
              <motion.span
                key={caption.id}
                className={caption.final ? 'ssa-caption-final' : undefined}
                initial={reduced ? { opacity: 0 } : { opacity: 0, y: 6, filter: 'blur(3px)' }}
                animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                exit={reduced ? { opacity: 0 } : { opacity: 0, y: -4, filter: 'blur(2px)' }}
                transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
              >
                {caption.text}
              </motion.span>
            )}
          </AnimatePresence>
        </figcaption>
      )}

      {showControls && (
        <Controls
          t={t}
          playing={playing}
          onToggle={toggle}
          onReplay={replay}
          onSeek={seek}
          reduced={reduced}
          onToggleReduced={() => setRmOverride(reduced ? 'off' : 'on')}
        />
      )}
    </figure>
  );
}

function Controls({ t, playing, onToggle, onReplay, onSeek, reduced, onToggleReduced }) {
  const barRef = useRef(null);
  const seekFromEvent = (e) => {
    const r = barRef.current.getBoundingClientRect();
    onSeek(((e.clientX - r.left) / r.width) * DURATION);
  };
  const onKey = (e) => {
    if (e.key === 'ArrowRight') onSeek(t + 1);
    else if (e.key === 'ArrowLeft') onSeek(t - 1);
    else return;
    e.preventDefault();
  };
  const beat = beatIndexAt(t);

  return (
    <div className="ssa-controls">
      <motion.button whileTap={{ scale: 0.92 }} className="ssa-btn" onClick={onToggle} aria-label={playing ? 'Pause' : 'Play'}>
        {playing ? (
          <svg viewBox="0 0 16 16" aria-hidden="true"><rect x="4" y="3" width="2.6" height="10" rx="1" /><rect x="9.4" y="3" width="2.6" height="10" rx="1" /></svg>
        ) : (
          <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 3.2v9.6a.6.6 0 0 0 .9.5l7.6-4.8a.6.6 0 0 0 0-1L5.9 2.7a.6.6 0 0 0-.9.5z" /></svg>
        )}
      </motion.button>
      <motion.button whileTap={{ scale: 0.92, rotate: -40 }} className="ssa-btn" onClick={onReplay} aria-label="Replay from start">
        <svg viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3.2 8a4.8 4.8 0 1 0 1.5-3.5" />
          <path d="M3 2.6v2.6h2.6" />
        </svg>
      </motion.button>

      <div
        ref={barRef}
        className="ssa-progress"
        role="slider"
        tabIndex={0}
        aria-label="Playback position"
        aria-valuemin={0}
        aria-valuemax={Math.round(DURATION)}
        aria-valuenow={Math.round(t)}
        aria-valuetext={`${BEATS[beat].label}, ${t.toFixed(0)} of ${DURATION.toFixed(0)} seconds`}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          seekFromEvent(e);
        }}
        onPointerMove={(e) => e.buttons === 1 && seekFromEvent(e)}
        onKeyDown={onKey}
      >
        <div className="ssa-track">
          {BEATS.map((b, i) => {
            const left = (b.start / DURATION) * 100;
            const width = ((b.end - b.start) / DURATION) * 100;
            const fill = Math.max(0, Math.min(1, (t - b.start) / (b.end - b.start)));
            return (
              <div key={b.id} className={`ssa-seg ${i === beat ? 'is-active' : ''}`} style={{ left: `${left}%`, width: `${width}%` }}>
                <div className="ssa-seg-fill" style={{ transform: `scaleX(${fill})` }} />
              </div>
            );
          })}
        </div>
        <div className="ssa-beat-label">{BEATS[beat].label}</div>
      </div>

      <button className={`ssa-chip ${reduced ? 'is-on' : ''}`} onClick={onToggleReduced} aria-pressed={reduced} title="Preview the reduced-motion version">
        Reduced motion
      </button>
    </div>
  );
}
