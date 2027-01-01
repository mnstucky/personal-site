import type { CypherCharacter, WeaponItem } from '../types/cypher';

// ============================================================================
// Shared Constants
// ============================================================================

/** Maximum number of recent GM tasks fetched/merged in live views. */
export const MAX_GM_TASKS_LIMIT = 60;

// ============================================================================
// Text & Number Parsing Helpers
// ============================================================================

export const WORD_NUMBERS: Readonly<Record<string, number>> = {
  a: 1,
  an: 1,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
};

/** Parses small English number words (a/an/one–ten) or integer strings; returns 0 on failure. */
export function parseSmallNumber(raw: string | undefined): number {
  if (!raw) return 0;
  const lower = raw.trim().toLowerCase();
  if (lower in WORD_NUMBERS) return WORD_NUMBERS[lower];
  const parsed = parseInt(lower, 10);
  return Number.isFinite(parsed) ? parsed : 0;
}

/** Strips leading bolt emoji and trailing version suffixes like `-v2` from ability names. */
export function stripAbilityVersionSuffix(name: string): string {
  return name.trim().replace(/^⚡\s*/, '').replace(/-v\d+$/i, '');
}

/** Canonical case-insensitive lookup key for matching abilities across catalog packs and sheets. */
export function normalizeAbilityKey(name: string | undefined): string {
  return stripAbilityVersionSuffix(name ?? '').toLowerCase();
}

export function extractSentences(text: string | undefined): string[] {
  return (text ?? '')
    .trim()
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

// ============================================================================
// Weapon Classification Helpers
// ============================================================================

const FIREARM_NAME_PATTERN =
  /\b(gun|pistol|rifle|shotgun|revolver|firearm|smg|carbine|blaster|sniper)\b/i;

export function getWeaponAttackMode(weapon: WeaponItem): 'melee' | 'ranged' {
  const traits = weapon.traits.map((t) => t.toLowerCase());
  if (
    traits.includes('ranged') ||
    traits.includes('thrown') ||
    traits.includes('gun') ||
    traits.includes('explosive')
  ) {
    return 'ranged';
  }
  return 'melee';
}

export function isWeaponFirearm(weapon: WeaponItem): boolean {
  const traits = weapon.traits.map((t) => t.toLowerCase());
  if (traits.includes('gun') || traits.includes('firearm')) return true;
  return FIREARM_NAME_PATTERN.test(weapon.name);
}

// ============================================================================
// Dice Formula Helpers
// ============================================================================

export interface ParsedDiceFormula {
  count: number;
  sides: number;
  bonus: number;
}

/**
 * Parses either a fixed positive integer (e.g. `"4"`) or `NdM(+B)` (e.g. `"1d6+2"`).
 * Fixed numbers are represented with `count: 0, sides: 0, bonus: value`.
 */
export function parseDiceFormula(formula?: string): ParsedDiceFormula | null {
  if (!formula) return null;
  const trimmed = formula.trim();
  const fixed = trimmed.match(/^(\d+)$/);
  if (fixed) {
    return { count: 0, sides: 0, bonus: Number(fixed[1]) };
  }
  const dice = trimmed.match(/^(\d+)d(\d+)(?:\s*\+\s*(\d+))?$/i);
  if (!dice) return null;
  return {
    count: Number(dice[1]),
    sides: Number(dice[2]),
    bonus: Number(dice[3] ?? 0),
  };
}

export function rollDiceFormula(formula?: string, rng: () => number = Math.random): number {
  const parsed = parseDiceFormula(formula);
  if (!parsed) return 1;
  let total = parsed.bonus;
  for (let i = 0; i < parsed.count; i++) {
    total += Math.floor(rng() * parsed.sides) + 1;
  }
  return Math.max(1, total);
}

export function averageDiceFormula(formula?: string): number {
  const parsed = parseDiceFormula(formula);
  if (!parsed) return 1;
  if (parsed.count === 0) return Math.max(1, parsed.bonus);
  return Math.max(1, Math.round((parsed.count * (parsed.sides + 1)) / 2) + parsed.bonus);
}

// ============================================================================
// Schema Type Guards
// ============================================================================

export function isCypherCharacterShape(obj: unknown): obj is CypherCharacter {
  if (!obj || typeof obj !== 'object') return false;
  const candidate = obj as Partial<CypherCharacter>;
  return (
    candidate.schemaVersion === 'og-crd-2026-v1' &&
    typeof candidate.stats === 'object' &&
    candidate.stats !== null &&
    typeof candidate.wounds === 'object' &&
    candidate.wounds !== null
  );
}

/**
 * Shared impaired-wound predicate used across sheet and enabler modifiers
 * (e.g. Tough As Nails / wounded_fury) so both agree on when the bonus activates.
 */
export function isCharacterImpairedByWounds(character: CypherCharacter): boolean {
  return character.wounds.major.current >= 1 || character.wounds.moderate.current >= 3;
}
