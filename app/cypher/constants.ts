import type { CypherCharacter, StatName } from '../types/cypher';

export interface StatMeta {
  key: StatName;
  label: string;
  color: string;
  bar: string;
  border: string;
  ring: string;
  bg: string;
}

export const STAT_KEYS: readonly StatName[] = ['might', 'speed', 'intellect'];

export const STAT_META: Record<StatName, StatMeta> = {
  might: {
    key: 'might',
    label: 'Might',
    color: 'text-orange-400',
    bar: 'bg-orange-400',
    border: 'border-orange-500/60',
    ring: 'border-orange-500/60',
    bg: 'bg-orange-500/10',
  },
  speed: {
    key: 'speed',
    label: 'Speed',
    color: 'text-emerald-400',
    bar: 'bg-emerald-400',
    border: 'border-emerald-500/60',
    ring: 'border-emerald-500/60',
    bg: 'bg-emerald-500/10',
  },
  intellect: {
    key: 'intellect',
    label: 'Intellect',
    color: 'text-sky-400',
    bar: 'bg-sky-400',
    border: 'border-sky-500/60',
    ring: 'border-sky-500/60',
    bg: 'bg-sky-500/10',
  },
};

export const STAT_LIST: readonly StatMeta[] = STAT_KEYS.map((key) => STAT_META[key]);

export const STAT_LABELS: Record<StatName, string> = {
  might: STAT_META.might.label,
  speed: STAT_META.speed.label,
  intellect: STAT_META.intellect.label,
};

export const EDITOR_INPUT_CLS =
  'w-full bg-zinc-800 border border-zinc-700 rounded px-2 py-1 text-xs text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-violet-500 transition-colors';

export const WIZARD_INPUT_CLS =
  'w-full bg-zinc-900 border border-zinc-700 rounded px-2 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-violet-500';

/**
 * Returns true when a character uses any legacy CSRD 2015–2025 element
 * (identity sentence slot, flavor, or ability) and needs the CSRD catalog loaded.
 */
export function needsLegacyCatalog(
  character: CypherCharacter,
  options?: { checkFocusFallback?: boolean }
): boolean {
  const { sentence } = character;
  return (
    sentence.focus.sourcePack === 'csrd_2015' ||
    sentence.type.sourcePack === 'csrd_2015' ||
    sentence.descriptor.sourcePack === 'csrd_2015' ||
    sentence.secondaryDescriptor?.sourcePack === 'csrd_2015' ||
    Boolean(sentence.flavor) ||
    character.abilities.some((ability) => ability.sourcePack === 'csrd_2015') ||
    Boolean(
      options?.checkFocusFallback && !sentence.focus.id?.startsWith('crd_')
    )
  );
}
