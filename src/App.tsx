import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Heart,
  OctagonX,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import { RoadsideGameEngine } from './game/engine';
import {
  CEFR_LEVELS,
  DEFAULT_GRAPHICS_FLAGS,
  type GraphicsFlags,
  type HudSnapshot,
  type InputState,
  type QuestionLevelFilter,
} from './game/types';

const GRAPHIC_TOGGLES: { key: keyof GraphicsFlags; label: string }[] = [
  { key: 'procedural', label: '1. Procedural Geometry' },
  { key: 'pbr', label: '2. PBR & Wet Reflections' },
  { key: 'atmosphere', label: '3. Atmospheric Scattering' },
  { key: 'volumetricFog', label: '4. Volumetric Fog & Shafts' },
  { key: 'particles', label: '5. GPU Instanced Particles' },
  { key: 'postProcess', label: '6. Motion Blur & Grading' },
];

const LEVEL_FILTERS: readonly QuestionLevelFilter[] = ['A1', 'A2', 'B1', 'B2', 'all'];

const INITIAL_HUD: HudSnapshot = {
  phase: 'title',
  selectedLevel: 'A1',
  levelStats: {
    A1: { total: 0, solved: 0, remaining: 0 },
    A2: { total: 0, solved: 0, remaining: 0 },
    B1: { total: 0, solved: 0, remaining: 0 },
    B2: { total: 0, solved: 0, remaining: 0 },
  },
  score: 0,
  bestScore: 0,
  streak: 0,
  lives: 3,
  answeredCorrect: 0,
  answeredTotal: 0,
  speedKmh: 0,
  isBraking: false,
  question: null,
  distanceToZone: null,
  initialZoneDistance: 150,
  lock: null,
  feedback: null,
  flashKind: null,
  flashAlpha: 0,
  muted: false,
  graphics: { ...DEFAULT_GRAPHICS_FLAGS },
  debug: {
    fps: 60,
    qualityTier: 'high',
    isSoftwareGl: false,
    drawCalls: 0,
    triangles: 0,
    deckRemaining: 0,
    deckTotal: 0,
    deckUsed: 0,
    fogDensity: 0,
    distanceTraveled: 0,
  },
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<RoadsideGameEngine | null>(null);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [debugOpen, setDebugOpen] = useState(false);
  const [pressedTouch, setPressedTouch] = useState<Record<keyof InputState, boolean>>({
    left: false,
    right: false,
    brake: false,
    reverse: false,
    throttle: false,
  });
  const [showTouchControls, setShowTouchControls] = useState(false);

  useEffect(() => {
    const hasTouch =
      window.matchMedia?.('(pointer: coarse)').matches ||
      navigator.maxTouchPoints > 0 ||
      window.innerWidth <= 820;
    setShowTouchControls(Boolean(hasTouch));
  }, []);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    const engine = new RoadsideGameEngine(mount, (snap) => setHud(snap));
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleTouchPress = (key: keyof InputState, down: boolean) => {
    engineRef.current?.setInputFlag(key, down);
    setPressedTouch((prev) => (prev[key] === down ? prev : { ...prev, [key]: down }));
  };

  const makeTouchHandlers = (key: keyof InputState) => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      handleTouchPress(key, true);
    },
    onPointerUp: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      handleTouchPress(key, false);
    },
    onPointerCancel: () => handleTouchPress(key, false),
    onLostPointerCapture: () => handleTouchPress(key, false),
  });

  const distRatio =
    hud.distanceToZone !== null && hud.initialZoneDistance > 0
      ? Math.max(0, Math.min(1, 1 - hud.distanceToZone / hud.initialZoneDistance))
      : 0;
  const isNearZone = hud.distanceToZone !== null && hud.distanceToZone <= 34;

  const accuracy =
    hud.answeredTotal > 0 ? Math.round((hud.answeredCorrect / hud.answeredTotal) * 100) : 0;

  return (
    <div className="rs-root">
      {/* Isolated WebGL canvas mount */}
      <div ref={mountRef} className="rs-canvas-host" />

      {/* Subtle screen-edge flash when postProcess composer is toggled off */}
      {!hud.graphics.postProcess && hud.flashKind && hud.flashAlpha > 0.01 && (
        <div
          className="rs-flash"
          style={{
            background: hud.flashKind === 'correct' ? 'rgba(47, 214, 124, 0.34)' : 'rgba(239, 77, 88, 0.36)',
            opacity: hud.flashAlpha,
          }}
        />
      )}

      {/* Title Screen */}
      {hud.phase === 'title' && (
        <div className="rs-title-overlay">
          <div className="rs-title-kicker">Endless Highway Quiz · German CEFR</div>
          <h1 className="rs-title-h1">
            ROADSIDE
            <br />
            SIGNAL
          </h1>
          <p className="rs-title-copy">
            Choose your German level, read the question ahead, and stop near or bump the matching sign on the right
            shoulder. Solved questions never repeat.
          </p>

          <div className="rs-level-grid" role="group" aria-label="Select CEFR Level">
            {LEVEL_FILTERS.map((lvl) => {
              const isSelected = hud.selectedLevel === lvl;
              const stats =
                lvl === 'all'
                  ? CEFR_LEVELS.reduce(
                      (acc, key) => ({
                        total: acc.total + hud.levelStats[key].total,
                        solved: acc.solved + hud.levelStats[key].solved,
                        remaining: acc.remaining + hud.levelStats[key].remaining,
                      }),
                      { total: 0, solved: 0, remaining: 0 },
                    )
                  : hud.levelStats[lvl];
              const isDone = stats.total > 0 && stats.remaining === 0;
              return (
                <button
                  key={lvl}
                  type="button"
                  className={`rs-level-btn${isSelected ? ' is-active' : ''}${isDone ? ' is-done' : ''}`}
                  onClick={() => engineRef.current?.setLevel(lvl)}
                >
                  <span className="rs-level-code">{lvl === 'all' ? 'ALL' : lvl}</span>
                </button>
              );
            })}
          </div>

          <div className="rs-title-actions">
            <button
              type="button"
              className="rs-primary-btn"
              onClick={() => engineRef.current?.startGame()}
            >
              <Play size={17} fill="currentColor" />
              {hud.debug.deckRemaining === 0 && hud.debug.deckTotal > 0 ? 'Level Complete' : `Drive ${hud.selectedLevel === 'all' ? 'All' : hud.selectedLevel}`}
            </button>
            {hud.debug.deckUsed > 0 && (
              <button
                type="button"
                className="rs-secondary-btn"
                onClick={() => engineRef.current?.resetDeck(hud.selectedLevel)}
              >
                <RotateCcw size={14} />
                Reset {hud.selectedLevel === 'all' ? 'All' : hud.selectedLevel}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Active Playing HUD */}
      {hud.phase === 'playing' && (
        <div className="rs-overlay-layer">
          <div className="rs-hud-top">
            {/* Left: Score, Streak & 3 Lives */}
            <div className="rs-stats-cluster">
              <div className="rs-score-line">
                <span className="rs-score-value">{hud.score.toLocaleString()}</span>
                <span className="rs-score-label">PTS</span>
                {hud.streak > 1 && <span className="rs-streak-tag">×{hud.streak}</span>}
              </div>
              <div className="rs-hearts" aria-label={`Lives: ${hud.lives}`}>
                {[0, 1, 2].map((i) => (
                  <Heart
                    key={i}
                    size={17}
                    className={i < hud.lives ? 'rs-heart-on' : 'rs-heart-off'}
                  />
                ))}
              </div>
            </div>

            {/* Center: Question Card */}
            {hud.question && (
              <div className={`rs-question-card${isNearZone ? ' is-near' : ''}`}>
                <div className="rs-question-meta">
                  <span className="rs-question-source-wrap">
                    <span className="rs-question-level-badge">{hud.question.level}</span>
                    <span className="rs-question-source">{hud.question.source || 'QUIZ'}</span>
                  </span>
                  {hud.distanceToZone !== null && (
                    <span className={`rs-question-dist${isNearZone ? ' is-near' : ''}`}>
                      {Math.round(hud.distanceToZone)} m
                    </span>
                  )}
                </div>
                <p className="rs-question-text">{hud.question.text}</p>
                <div className="rs-question-options">
                  {hud.question.options.map((opt, idx) => {
                    const isLocked = hud.lock?.optionIndex === idx;
                    const isReady = isLocked && hud.lock?.speedOk && (hud.lock?.distance ?? 99) <= 16.5;
                    const letter = ['A', 'B', 'C'][idx] ?? String(idx + 1);
                    return (
                      <div
                        key={idx}
                        className={`rs-option-chip${isReady ? ' is-ready' : isLocked ? ' is-locked' : ''}`}
                      >
                        <span className="rs-option-badge">{letter}</span>
                        <span className="rs-option-label">{opt}</span>
                      </div>
                    );
                  })}
                </div>
                <div className="rs-dist-bar-track">
                  <div
                    className={`rs-dist-bar-fill${isNearZone ? ' is-near' : ''}`}
                    style={{ width: `${Math.round(distRatio * 100)}%` }}
                  />
                </div>
              </div>
            )}

            {/* Right: Speedometer + Debug/Mute */}
            <div className="rs-right-cluster rs-interactive">
              <div className="rs-speed-readout">
                <div
                  className={`rs-speed-num${
                    Math.abs(hud.speedKmh) < 28 && hud.lock
                      ? ' is-ready'
                      : hud.isBraking || hud.speedKmh < 0
                        ? ' is-braking'
                        : ''
                  }`}
                >
                  {Math.abs(hud.speedKmh)}
                </div>
                <div className="rs-speed-unit">{hud.speedKmh < 0 ? 'REV KM/H' : 'KM/H'}</div>
              </div>
              <button
                type="button"
                className="rs-icon-btn"
                title={hud.muted ? 'Unmute audio' : 'Mute audio'}
                aria-label={hud.muted ? 'Unmute audio' : 'Mute audio'}
                onClick={() => engineRef.current?.toggleMute()}
              >
                {hud.muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
              </button>
              <button
                type="button"
                className={`rs-icon-btn${debugOpen ? ' is-active' : ''}`}
                title="Graphics Debug Panel"
                aria-label="Toggle Graphics Debug Panel"
                onClick={() => setDebugOpen((v) => !v)}
              >
                <SlidersHorizontal size={16} />
              </button>
            </div>
          </div>

          {/* Bottom Stop-Lock Indicator & Keyboard Hints */}
          <div className="rs-hud-bottom" style={{ paddingBottom: showTouchControls ? 86 : 0 }}>
            {hud.lock && (
              <div className={`rs-lock-card${hud.lock.speedOk && hud.lock.distance <= 16.5 ? ' is-ready' : ''}`}>
                <div className="rs-lock-answer">{hud.lock.text}</div>
                <div className="rs-lock-hint">
                  {hud.lock.distance > 16.5
                    ? `Pull closer (${hud.lock.distance.toFixed(1)} m)`
                    : hud.lock.speedOk
                      ? `Holding pick… ${Math.round(hud.lock.progress * 100)}%`
                      : 'Slow below 28 km/h to pick'}
                </div>
                {hud.lock.distance <= 16.5 && (
                  <div className="rs-lock-bar">
                    <div
                      className="rs-lock-bar-fill"
                      style={{ width: `${Math.round(hud.lock.progress * 100)}%` }}
                    />
                  </div>
                )}
              </div>
            )}
            <div className="rs-key-hints">A/D Steer · S/▼ Brake / Reverse · Space Stop · W/▲ Boost</div>
          </div>
        </div>
      )}

      {/* Non-blocking answer feedback banner */}
      {hud.phase === 'playing' && hud.feedback && (
        <div className={`rs-feedback-banner is-${hud.feedback.kind}`}>
          <div className="rs-feedback-title">{hud.feedback.title}</div>
          {hud.feedback.explanation && (
            <div className="rs-feedback-sub">{hud.feedback.explanation}</div>
          )}
        </div>
      )}

      {/* Collapsible Graphics Debug Panel (all 6 required techniques toggleable) */}
      {debugOpen && (
        <aside className="rs-debug-drawer" aria-label="Graphics Debug Panel">
          <div className="rs-debug-header">
            <span>Graphics Pipeline</span>
            <button
              type="button"
              className="rs-icon-btn"
              style={{ width: 24, height: 24 }}
              onClick={() => setDebugOpen(false)}
              aria-label="Close Debug Panel"
            >
              <X size={13} />
            </button>
          </div>
          {GRAPHIC_TOGGLES.map((item) => {
            const isOn = hud.graphics[item.key];
            return (
              <button
                key={item.key}
                type="button"
                className="rs-debug-row"
                onClick={() => engineRef.current?.toggleGraphic(item.key)}
              >
                <span>{item.label}</span>
                <span className={`rs-switch${isOn ? ' is-on' : ''}`} />
              </button>
            );
          })}
          <div className="rs-debug-metrics">
            <div className="rs-debug-metric">
              FPS <strong>{hud.debug.fps}</strong>
            </div>
            <div className="rs-debug-metric">
              TIER <strong>{hud.debug.qualityTier.toUpperCase()}</strong>
            </div>
            <div className="rs-debug-metric">
              MODE <strong>{hud.debug.isSoftwareGl ? 'SW' : 'GPU'}</strong>
            </div>
            <div className="rs-debug-metric">
              CALLS <strong>{hud.debug.drawCalls}</strong>
            </div>
            <div className="rs-debug-metric">
              LEVEL <strong>{hud.selectedLevel === 'all' ? 'ALL' : hud.selectedLevel}</strong>
            </div>
            <div className="rs-debug-metric">
              DIST <strong>{hud.debug.distanceTraveled}m</strong>
            </div>
          </div>
          <div className="rs-debug-levels" role="group" aria-label="Switch Level">
            {LEVEL_FILTERS.map((lvl) => (
              <button
                key={lvl}
                type="button"
                className={`rs-debug-lvl-btn${hud.selectedLevel === lvl ? ' is-active' : ''}`}
                onClick={() => engineRef.current?.setLevel(lvl)}
              >
                {lvl === 'all' ? 'ALL' : lvl}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="rs-debug-btn"
            onClick={() => engineRef.current?.resetDeck(hud.selectedLevel)}
          >
            Reset Solved ({hud.selectedLevel === 'all' ? 'ALL' : hud.selectedLevel})
          </button>
        </aside>
      )}

      {/* Title screen quick access to debug drawer */}
      {hud.phase === 'title' && (
        <div
          style={{
            position: 'absolute',
            top: 'max(14px, env(safe-area-inset-top))',
            right: 'max(14px, env(safe-area-inset-right))',
            zIndex: 25,
            display: 'flex',
            gap: 8,
          }}
        >
          <button
            type="button"
            className={`rs-icon-btn${debugOpen ? ' is-active' : ''}`}
            aria-label="Toggle Graphics Debug Panel"
            onClick={() => setDebugOpen((v) => !v)}
          >
            <SlidersHorizontal size={16} />
          </button>
        </div>
      )}

      {/* Mobile Touch Controls */}
      {hud.phase === 'playing' && showTouchControls && (
        <div className="rs-touch-layer">
          <div className="rs-touch-group">
            <button
              type="button"
              className={`rs-touch-btn${pressedTouch.left ? ' is-pressed' : ''}`}
              aria-label="Steer Left"
              {...makeTouchHandlers('left')}
            >
              <ChevronLeft size={26} />
              Left
            </button>
            <button
              type="button"
              className={`rs-touch-btn${pressedTouch.right ? ' is-pressed' : ''}`}
              aria-label="Steer Right"
              {...makeTouchHandlers('right')}
            >
              <ChevronRight size={26} />
              Right
            </button>
          </div>
          <div className="rs-touch-group">
            <button
              type="button"
              className={`rs-touch-btn is-gas${pressedTouch.throttle ? ' is-pressed' : ''}`}
              aria-label="Gas"
              {...makeTouchHandlers('throttle')}
            >
              <Zap size={20} />
              Gas
            </button>
            <button
              type="button"
              className={`rs-touch-btn is-brake${pressedTouch.reverse ? ' is-pressed' : ''}`}
              aria-label="Brake or Reverse"
              {...makeTouchHandlers('reverse')}
            >
              <OctagonX size={26} />
              Rev/Brk
            </button>
          </div>
        </div>
      )}

      {/* Game Over / Level Complete Screen */}
      {(hud.phase === 'gameover' || hud.phase === 'completed') && (
        <div className="rs-gameover-backdrop">
          <div className={`rs-gameover-card${hud.phase === 'completed' ? ' is-completed' : ''}`}>
            <div className="rs-gameover-kicker">
              {hud.phase === 'completed'
                ? `${hud.selectedLevel === 'all' ? 'All Levels' : `Level ${hud.selectedLevel}`} Cleared`
                : `Run Finished · ${hud.selectedLevel === 'all' ? 'ALL' : hud.selectedLevel}`}
            </div>
            <h2 className="rs-gameover-title">
              {hud.phase === 'completed' ? (
                <span className="rs-completed-heading">
                  <CheckCircle2 size={26} />
                  All Solved!
                </span>
              ) : (
                'Out of Lives'
              )}
            </h2>
            <div className="rs-gameover-grid">
              <div className="rs-stat-cell">
                <div className="rs-stat-cell-label">Score</div>
                <div className="rs-stat-cell-value">{hud.score.toLocaleString()}</div>
              </div>
              <div className="rs-stat-cell">
                <div className="rs-stat-cell-label">Level</div>
                <div className="rs-stat-cell-value">
                  {hud.selectedLevel === 'all' ? 'ALL' : hud.selectedLevel}
                </div>
              </div>
              <div className="rs-stat-cell">
                <div className="rs-stat-cell-label">Accuracy</div>
                <div className="rs-stat-cell-value">{accuracy}%</div>
              </div>
              <div className="rs-stat-cell">
                <div className="rs-stat-cell-label">Best</div>
                <div className="rs-stat-cell-value">{hud.bestScore.toLocaleString()}</div>
              </div>
            </div>
            <div className="rs-gameover-actions">
              {hud.phase === 'completed' ? (
                <button
                  type="button"
                  className="rs-primary-btn"
                  style={{ width: '100%', justifyContent: 'center' }}
                  onClick={() => {
                    engineRef.current?.resetDeck(hud.selectedLevel);
                    engineRef.current?.startGame();
                  }}
                >
                  <RotateCcw size={16} />
                  Reset &amp; Replay {hud.selectedLevel === 'all' ? 'All' : hud.selectedLevel}
                </button>
              ) : (
                <button
                  type="button"
                  className="rs-primary-btn"
                  style={{ width: '100%', justifyContent: 'center' }}
                  onClick={() => engineRef.current?.startGame()}
                >
                  <RotateCcw size={16} />
                  Restart
                </button>
              )}
              <button
                type="button"
                className="rs-secondary-btn"
                style={{ width: '100%', justifyContent: 'center' }}
                onClick={() => engineRef.current?.goToTitle()}
              >
                Choose Level
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
