import type { CypherCharacter } from '../../../types/cypher';
import {
  getFollowerAssetGrant,
  getFollowerDefaultDamage,
  getFollowerDefaultHealth,
} from '../../../lib/cypherRules';
import { collectCharacterConversionNotes } from '../../../lib/cypherCatalog';
import { SectionCard, SectionHeading } from '../ui/SectionCard';

interface FollowersAndNotesPanelProps {
  character: CypherCharacter;
}

export function FollowersAndNotesPanel({ character }: FollowersAndNotesPanelProps) {
  const conversionNotes = collectCharacterConversionNotes(character);
  const hasNotes = Boolean(
    character.background || character.appearance || character.notes
  );
  const hasFollowers = character.followers.length > 0;

  if (!hasFollowers && !hasNotes && conversionNotes.length === 0) {
    return null;
  }

  return (
    <>
      {(hasFollowers || hasNotes) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {hasFollowers && (
            <SectionCard>
              <div className="flex items-center justify-between gap-2">
                <SectionHeading>Followers</SectionHeading>
                <span className="text-[9px] text-zinc-500">
                  +1 Lvl every 2 tiers after acquiring
                </span>
              </div>
              {character.followers.map((f) => {
                const defaultHealth = getFollowerDefaultHealth(f.level);
                const defaultDmg = getFollowerDefaultDamage(f.level);
                const assetGrant = getFollowerAssetGrant(f);
                return (
                  <div
                    key={f.id}
                    className="p-2.5 rounded bg-zinc-900/70 border border-zinc-800 text-xs space-y-1.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="font-bold text-zinc-100">
                        {f.name}{' '}
                        <span className="text-zinc-400 font-normal">
                          Lvl {f.level} · {f.role}
                        </span>
                      </div>
                      <span
                        className="px-1.5 py-0.5 rounded bg-emerald-950/50 border border-emerald-700/60 text-[10px] font-bold text-emerald-300"
                        title="OG-CRD: Followers grant +1 asset, or +2 assets if level or relevant modification is 5+."
                      >
                        +{assetGrant} Asset{assetGrant > 1 ? 's' : ''}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[10px] text-zinc-300">
                      <span>
                        <span className="text-zinc-500">Health:</span>{' '}
                        {f.healthOrWounds?.trim() || `${defaultHealth} (Lvl×3)`}
                      </span>
                      <span>
                        <span className="text-zinc-500">Damage:</span>{' '}
                        {f.damage ?? defaultDmg}
                      </span>
                    </div>
                    {f.modifications && f.modifications.length > 0 && (
                      <div className="text-[10px] text-sky-300">
                        <span className="text-zinc-500">Modifications:</span>{' '}
                        {f.modifications.join(', ')}
                      </div>
                    )}
                    {f.abilities && f.abilities.length > 0 && (
                      <div className="text-[10px] text-violet-300">
                        <span className="text-zinc-500">Abilities:</span>{' '}
                        {f.abilities.join(', ')}
                      </div>
                    )}
                    {f.notes && <div className="text-[10px] text-zinc-400">{f.notes}</div>}
                  </div>
                );
              })}
            </SectionCard>
          )}
          {hasNotes && (
            <SectionCard className="space-y-1.5 text-xs">
              <SectionHeading>Background &amp; Notes</SectionHeading>
              {character.appearance && (
                <p className="text-zinc-400">
                  <strong className="text-zinc-300">Appearance:</strong> {character.appearance}
                </p>
              )}
              {character.background && (
                <p className="text-zinc-400">
                  <strong className="text-zinc-300">Background:</strong> {character.background}
                </p>
              )}
              {character.notes && (
                <p className="text-zinc-400 whitespace-pre-wrap">
                  <strong className="text-zinc-300">Notes:</strong> {character.notes}
                </p>
              )}
            </SectionCard>
          )}
        </div>
      )}

      {conversionNotes.length > 0 && (
        <details className="px-3 py-1.5 rounded-lg bg-amber-950/25 border border-amber-800/60 text-[11px] text-amber-200">
          <summary className="cursor-pointer font-bold text-amber-300 select-none">
            Legacy (2015–2025) → 2026 Conversion Summary ({conversionNotes.length})
          </summary>
          <ul className="mt-1.5 space-y-0.5 text-[10px] text-amber-200/90 list-disc list-inside">
            {conversionNotes.map((note, idx) => (
              <li key={idx}>{note}</li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}
