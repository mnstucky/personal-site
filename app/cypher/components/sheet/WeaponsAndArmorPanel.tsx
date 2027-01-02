'use client';

import type {
  CypherCharacter,
  DiceRollPreset,
  GmTask,
  WeaponItem,
  WoundSeverity,
} from '../../../types/cypher';
import {
  SHIELD_MAX_WOUNDS,
  buildGmTaskPreset,
  deriveShieldStatus,
  getShieldMaxWounds,
  getShieldWounds,
  getWeaponActionReminder,
  getWeaponAttackMode,
  getWeaponAttackModifiers,
} from '../../../lib/cypherRules';
import type { ComputedSheetModifiers } from '../../../lib/sheetModifiers';
import { SectionCard, SectionHeading } from '../ui/SectionCard';

interface WeaponsAndArmorPanelProps {
  character: CypherCharacter;
  sheetMods: ComputedSheetModifiers;
  weaponsWithUnarmed: WeaponItem[];
  isAttackTaskFocused: boolean;
  focusedTask: GmTask | null;
  onOpenRoller: (preset: DiceRollPreset) => void;
  onResetShield: (shieldId: string) => void;
  onToggleShieldWound: (
    shieldId: string,
    severity: WoundSeverity,
    index: number
  ) => void;
}

export function WeaponsAndArmorPanel({
  character,
  sheetMods,
  weaponsWithUnarmed,
  isAttackTaskFocused,
  focusedTask,
  onOpenRoller,
  onResetShield,
  onToggleShieldWound,
}: WeaponsAndArmorPanelProps) {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      <SectionCard>
        <SectionHeading>Weapons (Click Attack to Roll)</SectionHeading>
        <div className="space-y-1.5">
          {weaponsWithUnarmed.map((w) => {
            const mod = getWeaponAttackModifiers(character, w, sheetMods);
            const attackMode = getWeaponAttackMode(w);
            const actionReminder = getWeaponActionReminder(w.weight);
            const weightLabel = w.weight === 'unarmed' ? 'Light' : w.weight;
            return (
              <div
                key={w.id}
                className={`flex items-center justify-between gap-2 p-2 rounded border transition-all ${
                  isAttackTaskFocused
                    ? 'bg-amber-950/30 border-amber-400 ring-1 ring-amber-500/40'
                    : 'bg-zinc-900/70 border-zinc-800'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="font-bold text-zinc-100">{w.name}</span>
                    {isAttackTaskFocused && (
                      <span className="text-[9px] px-1 py-0.5 rounded bg-amber-500/20 border border-amber-500/50 text-amber-200 font-bold uppercase">
                        Suggested
                      </span>
                    )}
                    <span className="text-[9px] px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-300 capitalize">
                      {weightLabel}
                    </span>
                    <span className="text-[9px] px-1.5 py-0.5 rounded bg-zinc-800/80 text-zinc-400 capitalize">
                      {attackMode}
                    </span>
                    {mod.isExplosive && (
                      <span className="text-[9px] px-1.5 py-0.5 rounded bg-amber-950/60 border border-amber-700/60 text-amber-300 font-semibold">
                        Explosive · Area
                      </span>
                    )}
                    <span
                      className="text-[10px] text-orange-300 font-bold"
                      title={
                        mod.damageBonusSources.length > 0
                          ? `Includes ${mod.damageBonusSources.map((s) => `+${s.value} from ${s.sourceName}`).join(', ')}`
                          : undefined
                      }
                    >
                      {mod.totalBaseDamage} dmg
                    </span>
                    {mod.damageBonusSources.map((src) => (
                      <span
                        key={src.sourceId}
                        className="text-[9px] px-1.5 py-0.5 rounded bg-violet-950/50 border border-violet-800/60 text-violet-200"
                      >
                        +{src.value} {src.sourceName}
                      </span>
                    ))}
                    {actionReminder && (
                      <span
                        className={`text-[9px] px-1.5 py-0.5 rounded border font-semibold ${
                          actionReminder === 'First Action'
                            ? 'bg-emerald-950/50 text-emerald-300 border-emerald-900/60'
                            : 'bg-amber-950/50 text-amber-300 border-amber-900/60'
                        }`}
                        title={
                          w.weight === 'heavy'
                            ? 'OG-CRD: Requires two hands and a Last action; may move an immediate distance before or after, but the attack is hindered (−1).'
                            : 'OG-CRD: Attack eased (+1) and can be used as a First action.'
                        }
                      >
                        {w.weight === 'heavy' ? 'Last Action · 2H' : actionReminder}
                      </span>
                    )}
                    {!mod.proficient && (
                      <span className="text-[9px] px-1 py-0.5 rounded bg-red-950/50 text-red-300 border border-red-900/60">
                        Unproficient (−1)
                      </span>
                    )}
                  </div>
                  {w.weight === 'heavy' && (
                    <div className="text-[10px] text-amber-400/80">
                      Two hands · Moving immediate distance before/after hinders attack (−1)
                    </div>
                  )}
                  {w.notes && (
                    <div className="text-[10px] text-zinc-500">{w.notes}</div>
                  )}
                </div>
                <button
                  onClick={() => {
                    const heavyNote =
                      w.weight === 'heavy'
                        ? ['Heavy weapon: two hands, Last action (moving immediate distance hinders attack −1)']
                        : [];
                    return isAttackTaskFocused && focusedTask
                      ? onOpenRoller(
                          buildGmTaskPreset(focusedTask, character, {
                            label: `Attack: ${w.name} — ${focusedTask.title ?? focusedTask.description.slice(0, 32)}`,
                            stat: mod.stat,
                            skillSteps: mod.skillSteps,
                            situationalSteps: mod.steps,
                            situationalNotes: [...mod.notes, ...heavyNote],
                            weaponId: w.id,
                            weaponBaseDamage: mod.totalBaseDamage,
                            weaponTraits: w.traits,
                            isAreaAttack: mod.isExplosive || focusedTask.isAreaAttack,
                          })
                        )
                      : onOpenRoller({
                          label: `Attack: ${w.name}`,
                          kind: 'attack',
                          stat: mod.stat,
                          baseDifficulty: 3,
                          skillSteps: mod.skillSteps,
                          situationalSteps: mod.steps,
                          situationalNotes: [...mod.notes, ...heavyNote],
                          weaponId: w.id,
                          weaponBaseDamage: mod.totalBaseDamage,
                          weaponTraits: w.traits,
                          isAreaAttack: mod.isExplosive,
                          isAttack: true,
                        });
                  }}
                  className={`px-2.5 py-1 rounded text-white text-[10px] font-bold shrink-0 ${
                    isAttackTaskFocused
                      ? 'bg-amber-600 hover:bg-amber-500'
                      : 'bg-orange-600/80 hover:bg-orange-500'
                  }`}
                >
                  Attack
                </button>
              </div>
            );
          })}
        </div>
      </SectionCard>

      <SectionCard>
        <SectionHeading>Armor &amp; Shields</SectionHeading>
        {character.inventory.armor.length === 0 && character.inventory.shields.length === 0 ? (
          <p className="text-xs italic text-zinc-600">No armor or shields listed.</p>
        ) : (
          <div className="space-y-1.5">
            {character.inventory.armor.map((a) => (
              <div
                key={a.id}
                className="p-2 rounded bg-zinc-900/70 border border-zinc-800 text-xs flex justify-between items-center gap-2"
              >
                <div>
                  <div className="font-bold text-zinc-100">
                    {a.name}{' '}
                    <span className="text-[10px] font-normal text-zinc-400 capitalize">
                      ({a.weight})
                    </span>
                  </div>
                  <div className="text-[10px] text-zinc-400">
                    Block {a.blockModifier >= 0 ? `+${a.blockModifier}` : a.blockModifier} · Dodge{' '}
                    −{Math.abs(a.dodgePenalty)}
                    <span className="text-zinc-500"> · Eases Block to reduce wound severity</span>
                  </div>
                </div>
                <span
                  className={`text-[9px] px-1.5 py-0.5 rounded border ${
                    a.equipped
                      ? 'bg-emerald-950/40 border-emerald-800 text-emerald-300'
                      : 'bg-zinc-800 border-zinc-700 text-zinc-500'
                  }`}
                >
                  {a.equipped ? 'Equipped' : 'Stowed'}
                </span>
              </div>
            ))}
            {character.inventory.shields.map((s) => {
              const maxShieldWounds = getShieldMaxWounds(character);
              const wounds = getShieldWounds(s, maxShieldWounds);
              const status = deriveShieldStatus(wounds, maxShieldWounds);
              const hasAnyWound = wounds.minor > 0 || wounds.moderate > 0 || wounds.major > 0;
              return (
                <div
                  key={s.id}
                  className="p-2 rounded bg-zinc-900/70 border border-zinc-800 text-xs space-y-1.5"
                >
                  <div className="flex justify-between items-center gap-2">
                    <div>
                      <div className="font-bold text-zinc-100">{s.name}</div>
                      {s.notes && <div className="text-[10px] text-zinc-500">{s.notes}</div>}
                    </div>
                    <div className="flex items-center gap-1.5">
                      {hasAnyWound && (
                        <button
                          type="button"
                          onClick={() => onResetShield(s.id)}
                          className="text-[10px] px-1.5 py-0.5 rounded border border-zinc-700 bg-zinc-800 hover:bg-zinc-700 text-zinc-300"
                          title="Repair all wounds on this shield"
                        >
                          Reset
                        </button>
                      )}
                      <span
                        className={`text-[10px] px-2 py-0.5 rounded border font-bold capitalize ${
                          status === 'intact'
                            ? 'bg-emerald-950/40 border-emerald-700 text-emerald-300'
                            : status === 'damaged'
                              ? 'bg-amber-950/40 border-amber-700 text-amber-300'
                              : 'bg-red-950/50 border-red-700 text-red-300'
                        }`}
                      >
                        {status}
                      </span>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-[10px] text-zinc-400">
                    {(['minor', 'moderate', 'major'] as const).map((sev) => (
                      <div key={sev} className="flex items-center gap-1">
                        <span className="capitalize">{sev}</span>
                        {Array.from({ length: maxShieldWounds[sev] }).map((_, idx) => {
                          const filled = idx < wounds[sev];
                          const isBonusPip = idx >= SHIELD_MAX_WOUNDS[sev];
                          return (
                            <button
                              key={idx}
                              type="button"
                              onClick={() => onToggleShieldWound(s.id, sev, idx)}
                              className={`w-3 h-3 rounded-sm border transition-colors ${
                                filled
                                  ? sev === 'major'
                                    ? 'bg-red-500 border-red-400'
                                    : sev === 'moderate'
                                      ? 'bg-amber-500 border-amber-400'
                                      : 'bg-sky-500 border-sky-400'
                                  : isBonusPip
                                    ? 'bg-violet-950/40 border-violet-500/80 hover:border-violet-300'
                                    : 'bg-zinc-800 border-zinc-600 hover:border-zinc-400'
                              }`}
                              title={`Click to ${filled ? 'remove' : 'add'} ${sev} wound on ${s.name}${isBonusPip ? ' (Shield Master)' : ''}`}
                              aria-label={`Shield ${s.name} ${sev} wound ${idx + 1}`}
                            />
                          );
                        })}
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </SectionCard>
    </div>
  );
}
