import rawQuestions from '../../questions.json';
import {
  CEFR_LEVELS,
  type CefrLevel,
  type LevelStatsMap,
  type Question,
  type QuestionLevelFilter,
} from './types';

const STORAGE_KEY_SOLVED = 'roadside-signal-solved-ids-v1';
const STORAGE_KEY_LEVEL = 'roadside-signal-level-v1';
const STORAGE_KEY_BEST = 'roadside-signal-best-score-v1';

interface RawQuestionRecord {
  id: string;
  text: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  source: string;
}

function parseCefrLevel(id: string, source: string): CefrLevel {
  const match =
    id.match(/^(A1|A2|B1|B2)\b/i) ||
    source.match(/^(A1|A2|B1|B2)\b/i);
  if (match) {
    return match[1].toUpperCase() as CefrLevel;
  }
  return 'A1';
}

function normalizeQuestion(item: RawQuestionRecord): Question | null {
  if (!item || typeof item.id !== 'string' || !Array.isArray(item.options) || item.options.length !== 3) {
    return null;
  }
  const idx = item.correctIndex;
  if (idx !== 0 && idx !== 1 && idx !== 2) return null;
  const source = String(item.source ?? '');
  return {
    id: item.id,
    level: parseCefrLevel(item.id, source),
    text: String(item.text),
    options: [String(item.options[0]), String(item.options[1]), String(item.options[2])],
    correctIndex: idx,
    explanation: String(item.explanation ?? ''),
    source,
  };
}

const ALL_QUESTIONS: Question[] = (rawQuestions as RawQuestionRecord[])
  .map(normalizeQuestion)
  .filter((q): q is Question => q !== null);

const BY_ID = new Map<string, Question>();
const TOTAL_BY_LEVEL: Record<CefrLevel, number> = { A1: 0, A2: 0, B1: 0, B2: 0 };

for (const q of ALL_QUESTIONS) {
  BY_ID.set(q.id, q);
  TOTAL_BY_LEVEL[q.level] += 1;
}

function shuffleInPlace<T>(arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

function loadSolvedIds(): Set<string> {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY_SOLVED);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    const valid = new Set<string>();
    for (const id of parsed) {
      if (typeof id === 'string' && BY_ID.has(id)) {
        valid.add(id);
      }
    }
    return valid;
  } catch {
    return new Set();
  }
}

let saveTimer = 0;

function saveSolvedIds(solved: Set<string>, immediate = false): void {
  const write = () => {
    saveTimer = 0;
    try {
      window.localStorage.setItem(STORAGE_KEY_SOLVED, JSON.stringify(Array.from(solved)));
    } catch {
      // Ignore storage quota or private-mode errors
    }
  };
  if (saveTimer) {
    window.clearTimeout(saveTimer);
    saveTimer = 0;
  }
  if (immediate) {
    write();
  } else {
    saveTimer = window.setTimeout(write, 120);
  }
}

function loadSelectedLevel(): QuestionLevelFilter {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY_LEVEL);
    if (raw === 'all' || raw === 'A1' || raw === 'A2' || raw === 'B1' || raw === 'B2') {
      return raw;
    }
  } catch {
    // Ignore storage errors
  }
  return 'A1';
}

function saveSelectedLevel(level: QuestionLevelFilter): void {
  try {
    window.localStorage.setItem(STORAGE_KEY_LEVEL, level);
  } catch {
    // Ignore storage errors
  }
}

export function loadBestScore(): number {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY_BEST);
    const n = raw ? Number(raw) : 0;
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  } catch {
    return 0;
  }
}

export function saveBestScore(score: number): void {
  try {
    const current = loadBestScore();
    if (score > current) {
      window.localStorage.setItem(STORAGE_KEY_BEST, String(Math.floor(score)));
    }
  } catch {
    // Ignore storage errors
  }
}

/**
 * Shuffled CEFR-filtered question deck where solved questions are persisted in
 * localStorage and never drawn again unless the player explicitly resets progress.
 */
export class QuestionDeck {
  private solvedIds: Set<string>;
  private selectedLevel: QuestionLevelFilter;
  private deck: Question[] = [];
  private sessionMissedIds = new Set<string>();
  private runUsedOptions = new Set<string>();
  private runUsedCorrect = new Set<string>();

  constructor() {
    this.solvedIds = loadSolvedIds();
    this.selectedLevel = loadSelectedLevel();
    this.rebuildDeck();
  }

  get level(): QuestionLevelFilter {
    return this.selectedLevel;
  }

  get total(): number {
    if (this.selectedLevel === 'all') return ALL_QUESTIONS.length;
    return TOTAL_BY_LEVEL[this.selectedLevel];
  }

  get solvedCount(): number {
    if (this.selectedLevel === 'all') return this.solvedIds.size;
    let count = 0;
    for (const id of this.solvedIds) {
      const q = BY_ID.get(id);
      if (q && q.level === this.selectedLevel) count += 1;
    }
    return count;
  }

  get remainingCount(): number {
    return Math.max(0, this.total - this.solvedCount);
  }

  getLevelStats(): LevelStatsMap {
    const solvedCounts: Record<CefrLevel, number> = { A1: 0, A2: 0, B1: 0, B2: 0 };
    for (const id of this.solvedIds) {
      const q = BY_ID.get(id);
      if (q) {
        solvedCounts[q.level] += 1;
      }
    }
    const stats = {} as LevelStatsMap;
    for (const lvl of CEFR_LEVELS) {
      const total = TOTAL_BY_LEVEL[lvl];
      const solved = solvedCounts[lvl];
      stats[lvl] = {
        total,
        solved,
        remaining: Math.max(0, total - solved),
      };
    }
    return stats;
  }

  setLevel(level: QuestionLevelFilter): void {
    if (this.selectedLevel === level) return;
    this.selectedLevel = level;
    saveSelectedLevel(level);
    this.sessionMissedIds.clear();
    this.rebuildDeck();
  }

  startNewRun(): void {
    this.runUsedOptions.clear();
    this.runUsedCorrect.clear();
    this.sessionMissedIds.clear();
    this.rebuildDeck();
  }

  markSolved(id: string): void {
    if (!BY_ID.has(id)) return;
    this.solvedIds.add(id);
    this.sessionMissedIds.delete(id);
    this.deck = this.deck.filter((q) => q.id !== id);
    saveSolvedIds(this.solvedIds, true);
  }

  markMissed(id: string): void {
    if (!BY_ID.has(id) || this.solvedIds.has(id)) return;
    this.sessionMissedIds.add(id);
  }

  resetHistory(scope: QuestionLevelFilter = this.selectedLevel): void {
    if (scope === 'all') {
      this.solvedIds.clear();
    } else {
      for (const id of Array.from(this.solvedIds)) {
        const q = BY_ID.get(id);
        if (q && q.level === scope) {
          this.solvedIds.delete(id);
        }
      }
    }
    this.sessionMissedIds.clear();
    this.runUsedOptions.clear();
    this.runUsedCorrect.clear();
    saveSolvedIds(this.solvedIds, true);
    this.rebuildDeck();
  }

  flushPersistence(): void {
    if (saveTimer) {
      saveSolvedIds(this.solvedIds, true);
    }
  }

  draw(): Question | null {
    if (this.deck.length === 0) {
      // Re-queue only unsolved questions that were missed earlier in this session
      const retry = this.filterForLevel().filter(
        (q) => !this.solvedIds.has(q.id) && this.sessionMissedIds.has(q.id),
      );
      if (retry.length === 0) {
        return null;
      }
      this.sessionMissedIds.clear();
      this.deck = shuffleInPlace(retry);
    }

    // 1. Prefer a question with zero option strings seen in the current run
    let pickedIndex = -1;
    const scanLimit = Math.min(this.deck.length, 260);
    for (let i = 0; i < scanLimit; i++) {
      const candidate = this.deck[i];
      if (candidate.options.every((opt) => !this.runUsedOptions.has(opt.toLowerCase()))) {
        pickedIndex = i;
        break;
      }
    }

    // 2. Fallback: prefer a question whose correct answer text hasn't appeared in this run
    if (pickedIndex === -1) {
      for (let i = 0; i < scanLimit; i++) {
        const candidate = this.deck[i];
        const correct = candidate.options[candidate.correctIndex].toLowerCase();
        if (!this.runUsedCorrect.has(correct)) {
          pickedIndex = i;
          break;
        }
      }
    }

    // 3. Final fallback: take top of shuffled unsolved deck
    if (pickedIndex === -1) {
      pickedIndex = 0;
    }

    const q = this.deck.splice(pickedIndex, 1)[0];

    for (const opt of q.options) {
      this.runUsedOptions.add(opt.toLowerCase());
    }
    this.runUsedCorrect.add(q.options[q.correctIndex].toLowerCase());

    // Return a copy with shuffled option positions so the right girl position is randomized
    const order = shuffleInPlace([0, 1, 2]);
    const shuffledOptions: [string, string, string] = [
      q.options[order[0]],
      q.options[order[1]],
      q.options[order[2]],
    ];
    const newCorrectIndex = order.indexOf(q.correctIndex) as 0 | 1 | 2;

    return {
      ...q,
      options: shuffledOptions,
      correctIndex: newCorrectIndex,
    };
  }

  private filterForLevel(): Question[] {
    if (this.selectedLevel === 'all') return ALL_QUESTIONS;
    return ALL_QUESTIONS.filter((q) => q.level === this.selectedLevel);
  }

  private rebuildDeck(): void {
    const remaining = this.filterForLevel().filter(
      (q) => !this.solvedIds.has(q.id) && !this.sessionMissedIds.has(q.id),
    );
    this.deck = shuffleInPlace(remaining);
  }
}
