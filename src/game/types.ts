export type CefrLevel = 'A1' | 'A2' | 'B1' | 'B2';
export type QuestionLevelFilter = 'all' | CefrLevel;

export const CEFR_LEVELS: readonly CefrLevel[] = ['A1', 'A2', 'B1', 'B2'];

export interface LevelProgress {
  total: number;
  solved: number;
  remaining: number;
}

export type LevelStatsMap = Record<CefrLevel, LevelProgress>;

export interface Question {
  id: string;
  level: CefrLevel;
  text: string;
  options: [string, string, string];
  correctIndex: 0 | 1 | 2;
  explanation: string;
  source: string;
}

export interface GraphicsFlags {
  procedural: boolean;
  pbr: boolean;
  atmosphere: boolean;
  volumetricFog: boolean;
  particles: boolean;
  postProcess: boolean;
}

export type GamePhase = 'title' | 'playing' | 'gameover' | 'completed';

export type QualityTier = 'high' | 'medium' | 'low';

export interface FeedbackState {
  kind: 'correct' | 'wrong';
  title: string;
  explanation: string;
  until: number;
}

export interface LockCandidate {
  optionIndex: number;
  text: string;
  distance: number;
  progress: number; // 0..1 over 0.4s
  speedOk: boolean;
}

export interface InputState {
  left: boolean;
  right: boolean;
  brake: boolean;
  reverse: boolean;
  throttle: boolean;
}

export interface DebugStats {
  fps: number;
  qualityTier: QualityTier;
  isSoftwareGl: boolean;
  drawCalls: number;
  triangles: number;
  deckRemaining: number;
  deckTotal: number;
  deckUsed: number;
  fogDensity: number;
  distanceTraveled: number;
}

export interface HudSnapshot {
  phase: GamePhase;
  selectedLevel: QuestionLevelFilter;
  levelStats: LevelStatsMap;
  score: number;
  bestScore: number;
  streak: number;
  lives: number;
  answeredCorrect: number;
  answeredTotal: number;
  speedKmh: number;
  isBraking: boolean;
  question: Question | null;
  distanceToZone: number | null;
  initialZoneDistance: number;
  lock: LockCandidate | null;
  feedback: FeedbackState | null;
  flashKind: 'correct' | 'wrong' | null;
  flashAlpha: number;
  muted: boolean;
  graphics: GraphicsFlags;
  debug: DebugStats;
}

export const DEFAULT_GRAPHICS_FLAGS: GraphicsFlags = {
  procedural: true,
  pbr: true,
  atmosphere: true,
  volumetricFog: false,
  particles: true,
  postProcess: true,
};
