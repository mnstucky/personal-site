'use client';

import { useState } from 'react';
import {
  AbilityActionType,
  ArmorWeight,
  AttackTargetKind,
  CypherCharacter,
  CypherKind,
  CypherPowerTier,
  DefenseKind,
  ProficiencyCategory,
  RecoveryDuration,
  RecoveryLinkedDuration,
  SkillLevel,
  StatName,
  WeaponWeight,
} from '../../types/cypher';
import {
  ATTACK_TARGET_LABELS,
  DEFENSE_LABELS,
  GENRE_OPTIONS,
  PROFICIENCY_LABELS,
  RECOVERY_DURATION_LABELS,
  RECOVERY_LINKED_LABELS,
  SKILL_LEVEL_LABELS,
  clampTier,
  createDefaultCypherCharacter,
  deriveShieldStatus,
  getShieldMaxWounds,
  getShieldWounds,
  getWeaponActionReminder,
  getWeaponAttackMode,
  getWeaponBaseDamage,
  makeId,
  setWeaponAttackMode,
} from '../../lib/cypherRules';

import {
  applyDescriptorToCharacter,
  applySpeciesToCharacter,
  catalogAbilityToCharacterAbility,
  catalogArtifactToArtifactItem,
  catalogCypherToCypherItem,
  catalogSkillToSkillEntry,
} from '../../lib/cypherCatalog';
import { computeCharacterSheetModifiers } from '../../lib/sheetModifiers';
import { useCypherCatalog } from '../hooks/useCypherCatalog';
import {
  CatalogPickerModal,
  type CatalogPickerKind,
} from './CatalogPickerModal';

interface CharacterSheetEditorProps {
  character?: CypherCharacter;
  onSave: (char: CypherCharacter) => void;
  isNew?: boolean;
  isSaving?: boolean;
  formId?: string;
}

const ALL_PROFICIENCIES: ProficiencyCategory[] = [
  'light_weapon',
  'medium_weapon',
  'heavy_weapon',
  'unarmed',
  'light_armor',
  'medium_armor',
  'heavy_armor',
  'shield',
];

function numVal(v: string, fallback = 0): number {
  const parsed = parseInt(v, 10);
  return Number.isNaN(parsed) ? fallback : parsed;
}

function replaceAt<T>(items: T[], index: number, updater: (item: T) => T): T[] {
  return items.map((item, i) => (i === index ? updater(item) : item));
}

function removeAt<T>(items: T[], index: number): T[] {
  return items.filter((_, i) => i !== index);
}

export function CharacterSheetEditor({
  character,
  onSave,
  isNew = false,
  isSaving = false,
  formId,
}: CharacterSheetEditorProps) {
  const [form, setForm] = useState<CypherCharacter>(
    () => character ?? createDefaultCypherCharacter()
  );
  const [pickerKind, setPickerKind] = useState<CatalogPickerKind | null>(null);
  const needsLegacyCatalog =
    form.sentence.focus.sourcePack === 'csrd_2015' ||
    form.sentence.type.sourcePack === 'csrd_2015' ||
    form.sentence.descriptor.sourcePack === 'csrd_2015' ||
    form.sentence.secondaryDescriptor?.sourcePack === 'csrd_2015' ||
    Boolean(form.sentence.flavor);
  const { crdPack, csrdPack } = useCypherCatalog(needsLegacyCatalog);
  const sheetMods = computeCharacterSheetModifiers(form, { crdPack, csrdPack });

  const updateStat = (stat: StatName, field: 'currentPool' | 'maxPool' | 'edge', value: number) => {
    setForm((prev) => ({
      ...prev,
      stats: {
        ...prev.stats,
        [stat]: { ...prev.stats[stat], [field]: Math.max(0, value) },
      },
    }));
  };

  const toggleProficiency = (prof: ProficiencyCategory) => {
    setForm((prev) => {
      const has = prev.proficiencies.includes(prof);
      return {
        ...prev,
        proficiencies: has
          ? prev.proficiencies.filter((p) => p !== prof)
          : [...prev.proficiencies, prof],
      };
    });
  };

  const updateSkillAt = (
    index: number,
    updater: (skill: CypherCharacter['skills'][number]) => CypherCharacter['skills'][number]
  ) => {
    setForm((prev) => ({ ...prev, skills: replaceAt(prev.skills, index, updater) }));
  };

  const updateAbilityAt = (
    index: number,
    updater: (ability: CypherCharacter['abilities'][number]) => CypherCharacter['abilities'][number]
  ) => {
    setForm((prev) => ({ ...prev, abilities: replaceAt(prev.abilities, index, updater) }));
  };

  const updateWeaponAt = (
    index: number,
    updater: (
      weapon: CypherCharacter['inventory']['weapons'][number]
    ) => CypherCharacter['inventory']['weapons'][number]
  ) => {
    setForm((prev) => ({
      ...prev,
      inventory: {
        ...prev.inventory,
        weapons: replaceAt(prev.inventory.weapons, index, updater),
      },
    }));
  };

  const updateArmorAt = (
    index: number,
    updater: (
      armor: CypherCharacter['inventory']['armor'][number]
    ) => CypherCharacter['inventory']['armor'][number]
  ) => {
    setForm((prev) => ({
      ...prev,
      inventory: {
        ...prev.inventory,
        armor: replaceAt(prev.inventory.armor, index, updater),
      },
    }));
  };

  const updateShieldAt = (
    index: number,
    updater: (
      shield: CypherCharacter['inventory']['shields'][number]
    ) => CypherCharacter['inventory']['shields'][number]
  ) => {
    setForm((prev) => ({
      ...prev,
      inventory: {
        ...prev.inventory,
        shields: replaceAt(prev.inventory.shields, index, updater),
      },
    }));
  };

  const updateGearAt = (
    index: number,
    updater: (
      item: CypherCharacter['inventory']['gear'][number]
    ) => CypherCharacter['inventory']['gear'][number]
  ) => {
    setForm((prev) => ({
      ...prev,
      inventory: {
        ...prev.inventory,
        gear: replaceAt(prev.inventory.gear, index, updater),
      },
    }));
  };

  const updateCypherAt = (
    index: number,
    updater: (cypher: CypherCharacter['cyphers'][number]) => CypherCharacter['cyphers'][number]
  ) => {
    setForm((prev) => ({ ...prev, cyphers: replaceAt(prev.cyphers, index, updater) }));
  };

  const updateArtifactAt = (
    index: number,
    updater: (
      artifact: CypherCharacter['artifacts'][number]
    ) => CypherCharacter['artifacts'][number]
  ) => {
    setForm((prev) => ({ ...prev, artifacts: replaceAt(prev.artifacts, index, updater) }));
  };

  const updateActiveEffectAt = (
    index: number,
    updater: (
      effect: NonNullable<CypherCharacter['activeEffects']>[number]
    ) => NonNullable<CypherCharacter['activeEffects']>[number]
  ) => {
    setForm((prev) => ({
      ...prev,
      activeEffects: replaceAt(prev.activeEffects ?? [], index, updater),
    }));
  };

  return (
    <form
      id={formId}
      onSubmit={(e) => {
        e.preventDefault();
        if (isSaving) return;
        onSave(form);
      }}
      className="space-y-5 text-xs"
    >
      {/* Identity & Sentence */}
      <section className="space-y-2.5 p-3 rounded-lg bg-zinc-950/50 border border-zinc-800">
        <h3 className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">
          Identity & Character Sentence
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <Field label="Name">
            <input
              value={form.name}
              onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
              className={inputCls}
              placeholder="Character name"
            />
          </Field>
          <Field label="Genre">
            <select
              value={form.genre}
              onChange={(e) => setForm((prev) => ({ ...prev, genre: e.target.value }))}
              className={inputCls}
            >
              {GENRE_OPTIONS.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Player Name">
            <input
              value={form.playerName ?? ''}
              onChange={(e) => setForm((prev) => ({ ...prev, playerName: e.target.value }))}
              className={inputCls}
            />
          </Field>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
          <Field label="Descriptor">
            <div className="flex gap-1">
              <input
                value={form.sentence.descriptor.name}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    sentence: {
                      ...prev.sentence,
                      descriptor: { ...prev.sentence.descriptor, name: e.target.value },
                    },
                  }))
                }
                className={inputCls}
                placeholder="e.g. Clever"
              />
              <button
                type="button"
                onClick={() => setPickerKind('descriptor')}
                className="px-1.5 py-1 rounded border border-zinc-700 bg-zinc-900 text-[10px] text-violet-300 hover:bg-zinc-800 shrink-0"
                title="Browse SRD Descriptors"
              >
                SRD
              </button>
            </div>
          </Field>
          <Field label="Species (Optional)">
            <div className="flex gap-1">
              <input
                value={form.sentence.species?.name ?? ''}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    sentence: {
                      ...prev.sentence,
                      species: e.target.value
                        ? { id: prev.sentence.species?.id ?? makeId('sp'), name: e.target.value }
                        : undefined,
                    },
                  }))
                }
                className={inputCls}
                placeholder="Optional"
              />
              <button
                type="button"
                onClick={() => setPickerKind('species')}
                className="px-1.5 py-1 rounded border border-zinc-700 bg-zinc-900 text-[10px] text-violet-300 hover:bg-zinc-800 shrink-0"
                title="Browse 2026 SRD Species"
              >
                SRD
              </button>
            </div>
          </Field>
          <Field label="Type">
            <div className="flex gap-1">
              <input
                value={form.sentence.type.name}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    sentence: {
                      ...prev.sentence,
                      type: { ...prev.sentence.type, name: e.target.value },
                    },
                  }))
                }
                className={inputCls}
                placeholder="e.g. Explorer"
              />
              <button
                type="button"
                onClick={() => setPickerKind('type')}
                className="px-1.5 py-1 rounded border border-zinc-700 bg-zinc-900 text-[10px] text-violet-300 hover:bg-zinc-800 shrink-0"
                title="Browse SRD Types"
              >
                SRD
              </button>
            </div>
          </Field>
          <Field label="Focus">
            <div className="flex gap-1">
              <input
                value={form.sentence.focus.name}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    sentence: {
                      ...prev.sentence,
                      focus: { ...prev.sentence.focus, name: e.target.value },
                    },
                  }))
                }
                className={inputCls}
                placeholder="e.g. Bears a Halo of Fire"
              />
              <button
                type="button"
                onClick={() => setPickerKind('focus')}
                className="px-1.5 py-1 rounded border border-zinc-700 bg-zinc-900 text-[10px] text-violet-300 hover:bg-zinc-800 shrink-0"
                title="Browse SRD Foci"
              >
                SRD
              </button>
            </div>
          </Field>
        </div>
      </section>

      {/* Stats, Tier, Effort, Wounds, XP, Resource Points */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="space-y-2.5 p-3 rounded-lg bg-zinc-950/50 border border-zinc-800">
          <h3 className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">
            Stat Pools & Edges
          </h3>
          {(['might', 'speed', 'intellect'] as StatName[]).map((s) => {
            const effStat = sheetMods.stats[s];
            return (
              <div key={s} className="space-y-0.5">
                <div className="grid grid-cols-4 gap-2 items-end">
                  <div className="font-bold capitalize text-zinc-300 pb-1.5">{s}</div>
                  <Field label="Current">
                    <input
                      type="number"
                      value={form.stats[s].currentPool}
                      onChange={(e) => updateStat(s, 'currentPool', numVal(e.target.value))}
                      className={inputCls}
                    />
                  </Field>
                  <Field label="Max (Base)">
                    <input
                      type="number"
                      value={form.stats[s].maxPool}
                      onChange={(e) => updateStat(s, 'maxPool', numVal(e.target.value))}
                      className={inputCls}
                    />
                  </Field>
                  <Field label="Edge (Base)">
                    <input
                      type="number"
                      value={form.stats[s].edge}
                      onChange={(e) => updateStat(s, 'edge', numVal(e.target.value))}
                      className={inputCls}
                    />
                  </Field>
                </div>
                {(effStat.poolBonus > 0 || effStat.edgeBonus > 0) && (
                  <div className="text-[9px] text-violet-300 pl-1">
                    Effective:{' '}
                    {effStat.poolBonus > 0 && (
                      <span>
                        Max {effStat.effectiveMaxPool} (+{effStat.poolBonus} from{' '}
                        {effStat.poolSources.map((x) => x.sourceName).join(', ')})
                      </span>
                    )}
                    {effStat.poolBonus > 0 && effStat.edgeBonus > 0 && ' · '}
                    {effStat.edgeBonus > 0 && (
                      <span>
                        Edge {effStat.effectiveEdge} (+{effStat.edgeBonus} from{' '}
                        {effStat.edgeSources.map((x) => x.sourceName).join(', ')})
                      </span>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </section>

        <section className="space-y-2.5 p-3 rounded-lg bg-zinc-950/50 border border-zinc-800">
          <h3 className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">
            Tier, Effort, Wounds & Progress
          </h3>
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
            <Field label="Tier (1-6)">
              <input
                type="number"
                min={1}
                max={6}
                value={form.tier}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, tier: clampTier(numVal(e.target.value, 1)) }))
                }
                className={inputCls}
              />
            </Field>
            <Field label="Max Effort">
              <input
                type="number"
                min={1}
                value={form.maxEffort}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    maxEffort: Math.max(1, numVal(e.target.value, 1)),
                  }))
                }
                className={inputCls}
              />
            </Field>
            <Field label="Cypher Lim">
              <input
                type="number"
                min={0}
                value={form.cypherLimit}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    cypherLimit: Math.max(0, numVal(e.target.value, 2)),
                  }))
                }
                className={inputCls}
              />
            </Field>
            <Field label="XP">
              <input
                type="number"
                min={0}
                value={form.advancement.xpCurrent}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    advancement: {
                      ...prev.advancement,
                      xpCurrent: Math.max(0, numVal(e.target.value)),
                    },
                  }))
                }
                className={inputCls}
              />
            </Field>
            <Field label="Resources">
              <input
                type="number"
                min={0}
                value={form.advancement.resourcePoints}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    advancement: {
                      ...prev.advancement,
                      resourcePoints: Math.max(0, numVal(e.target.value)),
                    },
                  }))
                }
                className={inputCls}
              />
            </Field>
            <Field label="Rec. (Base)">
              <input
                type="number"
                value={form.recoveries.bonus}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    recoveries: { ...prev.recoveries, bonus: numVal(e.target.value) },
                  }))
                }
                className={inputCls}
              />
            </Field>
          </div>
          {(sheetMods.cypherLimit.effectiveLimit !== form.cypherLimit ||
            sheetMods.cypherLimit.conditionalExtra > 0 ||
            sheetMods.recoveries.effectiveBonus !== form.recoveries.bonus ||
            sheetMods.recoveries.baseBreakdown.length > 0) && (
            <div className="text-[9px] text-violet-300 space-y-0.5">
              {(sheetMods.cypherLimit.effectiveLimit !== form.cypherLimit ||
                sheetMods.cypherLimit.conditionalExtra > 0) && (
                <div>
                  Effective Cypher Limit: {sheetMods.cypherLimit.effectiveLimit}
                  {sheetMods.cypherLimit.conditionalExtra > 0
                    ? ` + ${sheetMods.cypherLimit.conditionalExtra} conditional`
                    : ''}{' '}
                  (
                  {[
                    ...sheetMods.cypherLimit.unconditionalSources,
                    ...sheetMods.cypherLimit.conditionalSources,
                  ]
                    .map((s) => s.label)
                    .join(', ')}
                  )
                </div>
              )}
              {(sheetMods.recoveries.effectiveBonus !== form.recoveries.bonus ||
                sheetMods.recoveries.baseBreakdown.length > 0) && (
                <div className="text-emerald-300">
                  Effective Recovery Roll: 1d6 + {form.tier + sheetMods.recoveries.effectiveBonus}{' '}
                  (Tier {form.tier}{' '}
                  {sheetMods.recoveries.effectiveBonus >= 0
                    ? `+ ${sheetMods.recoveries.effectiveBonus}`
                    : `− ${Math.abs(sheetMods.recoveries.effectiveBonus)}`}
                  :{' '}
                  {[
                    ...sheetMods.recoveries.baseBreakdown,
                    ...sheetMods.recoveries.bonusSources,
                  ]
                    .map((s) => s.label)
                    .join(', ')}
                  )
                </div>
              )}
            </div>
          )}

          {form.genre === 'superheroes' && (
            <div className="w-32">
              <Field label="Superhero Rank (1-5)">
                <input
                  type="number"
                  min={1}
                  max={5}
                  value={form.superheroRank ?? 1}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      superheroRank: Math.max(1, Math.min(5, numVal(e.target.value, 1))),
                    }))
                  }
                  className={inputCls}
                />
              </Field>
            </div>
          )}

          <div className="grid grid-cols-3 gap-2 pt-1">
            {(['minor', 'moderate', 'major'] as const).map((sev) => {
              const effW = sheetMods.wounds[sev];
              return (
                <div key={sev} className="space-y-0.5">
                  <div className="flex items-end gap-1">
                    <Field label={`${sev} cur`}>
                      <input
                        type="number"
                        min={0}
                        value={form.wounds[sev].current}
                        onChange={(e) =>
                          setForm((prev) => ({
                            ...prev,
                            wounds: {
                              ...prev.wounds,
                              [sev]: {
                                ...prev.wounds[sev],
                                current: Math.max(0, numVal(e.target.value)),
                              },
                            },
                          }))
                        }
                        className={inputCls}
                      />
                    </Field>
                    <Field label="max">
                      <input
                        type="number"
                        min={1}
                        value={form.wounds[sev].max}
                        onChange={(e) =>
                          setForm((prev) => ({
                            ...prev,
                            wounds: {
                              ...prev.wounds,
                              [sev]: {
                                ...prev.wounds[sev],
                                max: Math.max(1, numVal(e.target.value, 3)),
                              },
                            },
                          }))
                        }
                        className={inputCls}
                      />
                    </Field>
                  </div>
                  {effW.bonusMax > 0 && (
                    <div className="text-[9px] text-violet-300 truncate" title={effW.bonusSources.map((s) => s.label).join(', ')}>
                      +{effW.bonusMax} ({effW.bonusSources.map((s) => s.sourceName).join(', ')}) →{' '}
                      {effW.effectiveMax}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Proficiencies */}
      <section className="space-y-2 p-3 rounded-lg bg-zinc-950/50 border border-zinc-800">
        <h3 className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">
          Proficiencies (&ldquo;Freely Use&rdquo;)
        </h3>
        <div className="flex flex-wrap gap-1.5">
          {ALL_PROFICIENCIES.map((p) => {
            const active = form.proficiencies.includes(p);
            return (
              <button
                key={p}
                type="button"
                onClick={() => toggleProficiency(p)}
                className={`px-2.5 py-1 rounded border text-[11px] transition-colors ${
                  active
                    ? 'bg-emerald-950/50 border-emerald-600 text-emerald-200 font-bold'
                    : 'bg-zinc-900 border-zinc-800 text-zinc-500 hover:text-zinc-300'
                }`}
              >
                {active ? '✓ ' : ''}
                {PROFICIENCY_LABELS[p]}
              </button>
            );
          })}
        </div>
      </section>

      {/* Recovery Slot Overrides */}
      <section className="space-y-2 p-3 rounded-lg bg-zinc-950/50 border border-zinc-800">
        <h3 className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">
          Recovery Roll Slots (Overrideable by Abilities)
        </h3>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {form.recoveries.slots.map((slot, idx) => (
            <div key={slot.id} className="space-y-1">
              <select
                value={slot.duration}
                onChange={(e) => {
                  const duration = e.target.value as RecoveryDuration;
                  setForm((prev) => ({
                    ...prev,
                    recoveries: {
                      ...prev.recoveries,
                      slots: replaceAt(prev.recoveries.slots, idx, (s) => ({
                        ...s,
                        duration,
                        label: RECOVERY_DURATION_LABELS[duration],
                      })),
                    },
                  }));
                }}
                className={inputCls}
              >
                {(Object.keys(RECOVERY_DURATION_LABELS) as RecoveryDuration[]).map((d) => (
                  <option key={d} value={d}>
                    {RECOVERY_DURATION_LABELS[d]}
                  </option>
                ))}
              </select>
            </div>
          ))}
        </div>
      </section>

      {/* Skills & Abilities */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Skills */}
        <section className="space-y-2 p-3 rounded-lg bg-zinc-950/50 border border-zinc-800">
          <div className="flex justify-between items-center">
            <h3 className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">Skills</h3>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPickerKind('skill')}
                className="text-[10px] text-emerald-400 hover:text-emerald-300"
              >
                Browse SRD
              </button>
              <button
                type="button"
                onClick={() =>
                  setForm((prev) => ({
                    ...prev,
                    skills: [
                      ...prev.skills,
                      {
                        id: makeId('sk'),
                        name: '',
                        level: 'trained',
                        isTierRestricted: false,
                        isCombatSkill: false,
                        defaultStat: 'intellect',
                      },
                    ],
                  }))
                }
                className="text-[10px] text-violet-400 hover:text-violet-300"
              >
                + Add Skill
              </button>
            </div>
          </div>
          <div className="space-y-2">
            {form.skills.map((s, i) => (
              <div key={s.id} className="p-2 rounded bg-zinc-900/70 border border-zinc-800 space-y-1.5">
                <div className="flex gap-1.5 items-center">
                  <input
                    value={s.name}
                    onChange={(e) => updateSkillAt(i, (sk) => ({ ...sk, name: e.target.value }))}
                    placeholder="Skill Name"
                    className={`${inputCls} flex-1`}
                  />
                  <select
                    value={s.level}
                    onChange={(e) =>
                      updateSkillAt(i, (sk) => ({ ...sk, level: e.target.value as SkillLevel }))
                    }
                    className="bg-zinc-800 border border-zinc-700 rounded px-1.5 py-1 text-[10px] text-zinc-200"
                  >
                    {(Object.keys(SKILL_LEVEL_LABELS) as SkillLevel[]).map((lvl) => (
                      <option key={lvl} value={lvl}>
                        {SKILL_LEVEL_LABELS[lvl]}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() =>
                      setForm((prev) => ({ ...prev, skills: removeAt(prev.skills, i) }))
                    }
                    className="text-zinc-500 hover:text-red-400 text-base px-1"
                  >
                    &times;
                  </button>
                </div>
                <div className="flex flex-wrap gap-2 items-center text-[10px] text-zinc-400">
                  <select
                    value={s.defaultStat ?? 'intellect'}
                    onChange={(e) =>
                      updateSkillAt(i, (sk) => ({ ...sk, defaultStat: e.target.value as StatName }))
                    }
                    className="bg-zinc-800 border border-zinc-700 rounded px-1 py-0.5 text-[10px]"
                  >
                    <option value="might">Might</option>
                    <option value="speed">Speed</option>
                    <option value="intellect">Intellect</option>
                  </select>
                  <select
                    value={s.specialization?.kind ?? 'none'}
                    onChange={(e) => {
                      const val = e.target.value;
                      updateSkillAt(i, (sk) => {
                        if (val === 'none') {
                          return { ...sk, specialization: undefined, isCombatSkill: false };
                        }
                        if (val === 'attack') {
                          return {
                            ...sk,
                            isCombatSkill: true,
                            isTierRestricted: true,
                            specialization: { kind: 'attack', target: 'light_bladed' },
                          };
                        }
                        if (val === 'defense') {
                          return {
                            ...sk,
                            isCombatSkill: true,
                            isTierRestricted: true,
                            specialization: { kind: 'defense', target: 'dodge' },
                          };
                        }
                        return {
                          ...sk,
                          specialization: { kind: 'subskill', label: '' },
                        };
                      });
                    }}
                    className="bg-zinc-800 border border-zinc-700 rounded px-1 py-0.5 text-[10px]"
                  >
                    <option value="none">General</option>
                    <option value="attack">Attack Spec</option>
                    <option value="defense">Defense Spec</option>
                    <option value="subskill">Subskill</option>
                  </select>
                  {s.specialization?.kind === 'attack' && (
                    <select
                      value={s.specialization.target}
                      onChange={(e) =>
                        updateSkillAt(i, (sk) => ({
                          ...sk,
                          specialization: {
                            kind: 'attack',
                            target: e.target.value as AttackTargetKind,
                          },
                        }))
                      }
                      className="bg-zinc-800 border border-zinc-700 rounded px-1 py-0.5 text-[10px]"
                    >
                      {(Object.keys(ATTACK_TARGET_LABELS) as AttackTargetKind[]).map((t) => (
                        <option key={t} value={t}>
                          {ATTACK_TARGET_LABELS[t]}
                        </option>
                      ))}
                    </select>
                  )}
                  {s.specialization?.kind === 'defense' && (
                    <select
                      value={s.specialization.target}
                      onChange={(e) =>
                        updateSkillAt(i, (sk) => ({
                          ...sk,
                          specialization: {
                            kind: 'defense',
                            target: e.target.value as DefenseKind,
                          },
                        }))
                      }
                      className="bg-zinc-800 border border-zinc-700 rounded px-1 py-0.5 text-[10px]"
                    >
                      {(Object.keys(DEFENSE_LABELS) as DefenseKind[]).map((d) => (
                        <option key={d} value={d}>
                          {DEFENSE_LABELS[d]}
                        </option>
                      ))}
                    </select>
                  )}
                  <label className="flex items-center gap-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={s.isTierRestricted}
                      onChange={(e) =>
                        updateSkillAt(i, (sk) => ({ ...sk, isTierRestricted: e.target.checked }))
                      }
                    />
                    Tier-restr.
                  </label>
                  {s.isTierRestricted && (
                    <label className="flex items-center gap-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={!!s.tierRestrictionBypassed}
                        onChange={(e) =>
                          updateSkillAt(i, (sk) => ({
                            ...sk,
                            tierRestrictionBypassed: e.target.checked,
                          }))
                        }
                      />
                      Bypassed
                    </label>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Abilities */}
        <section className="space-y-2 p-3 rounded-lg bg-zinc-950/50 border border-zinc-800">
          <div className="flex justify-between items-center">
            <h3 className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">
              Special Abilities
            </h3>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPickerKind('ability')}
                className="text-[10px] text-emerald-400 hover:text-emerald-300"
              >
                Browse SRD
              </button>
              <button
                type="button"
                onClick={() =>
                  setForm((prev) => ({
                    ...prev,
                    abilities: [
                      ...prev.abilities,
                      {
                        id: makeId('ab'),
                        name: '',
                        actionType: 'action',
                        cost: { stat: 'intellect', amount: 0 },
                        duration: 'instant',
                        description: '',
                      },
                    ],
                  }))
                }
                className="text-[10px] text-violet-400 hover:text-violet-300"
              >
                + Add Ability
              </button>
            </div>
          </div>
          <div className="space-y-2">
            {form.abilities.map((a, i) => (
              <div key={a.id} className="p-2 rounded bg-zinc-900/70 border border-zinc-800 space-y-1.5">
                <div className="flex gap-1.5 items-center">
                  <input
                    value={a.name}
                    onChange={(e) => updateAbilityAt(i, (ab) => ({ ...ab, name: e.target.value }))}
                    placeholder="Ability Name"
                    className={`${inputCls} flex-1`}
                  />
                  <input
                    type="number"
                    min={0}
                    value={a.cost?.amount ?? 0}
                    onChange={(e) =>
                      updateAbilityAt(i, (ab) => ({
                        ...ab,
                        cost: { stat: ab.cost?.stat ?? 'intellect', amount: numVal(e.target.value) },
                      }))
                    }
                    className="w-14 bg-zinc-800 border border-zinc-700 rounded px-1.5 py-1 text-xs"
                    placeholder="Cost"
                  />
                  <select
                    value={a.cost?.stat ?? 'intellect'}
                    onChange={(e) =>
                      updateAbilityAt(i, (ab) => ({
                        ...ab,
                        cost: {
                          stat: e.target.value as StatName,
                          amount: ab.cost?.amount ?? 0,
                        },
                      }))
                    }
                    className="bg-zinc-800 border border-zinc-700 rounded px-1 py-1 text-[10px]"
                  >
                    <option value="might">MGT</option>
                    <option value="speed">SPD</option>
                    <option value="intellect">INT</option>
                  </select>
                  <button
                    type="button"
                    onClick={() =>
                      setForm((prev) => ({ ...prev, abilities: removeAt(prev.abilities, i) }))
                    }
                    className="text-zinc-500 hover:text-red-400 text-base px-1"
                  >
                    &times;
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5 text-[10px]">
                  <select
                    value={a.actionType}
                    onChange={(e) =>
                      updateAbilityAt(i, (ab) => ({
                        ...ab,
                        actionType: e.target.value as AbilityActionType,
                      }))
                    }
                    className="bg-zinc-800 border border-zinc-700 rounded px-1 py-0.5"
                  >
                    <option value="enabler">Enabler</option>
                    <option value="action">Action</option>
                    <option value="part_of_action">Part of Action</option>
                    <option value="reaction">Reaction</option>
                    <option value="extended">Extended</option>
                  </select>
                  <select
                    value={a.duration ?? 'instant'}
                    onChange={(e) =>
                      updateAbilityAt(i, (ab) => ({
                        ...ab,
                        duration: e.target.value as RecoveryLinkedDuration,
                      }))
                    }
                    className="bg-zinc-800 border border-zinc-700 rounded px-1 py-0.5"
                  >
                    {(Object.keys(RECOVERY_LINKED_LABELS) as RecoveryLinkedDuration[]).map((d) => (
                      <option key={d} value={d}>
                        {RECOVERY_LINKED_LABELS[d]}
                      </option>
                    ))}
                  </select>
                  <input
                    value={a.selectedChoice ?? ''}
                    onChange={(e) =>
                      updateAbilityAt(i, (ab) => ({ ...ab, selectedChoice: e.target.value }))
                    }
                    placeholder="Held choice (e.g. cypher)"
                    className="flex-1 min-w-[120px] bg-zinc-800 border border-zinc-700 rounded px-1.5 py-0.5"
                  />
                </div>
                <textarea
                  value={a.description}
                  onChange={(e) =>
                    updateAbilityAt(i, (ab) => ({ ...ab, description: e.target.value }))
                  }
                  placeholder="Description"
                  className="w-full bg-zinc-800 border border-zinc-700 rounded px-2 py-1 text-[11px] text-zinc-300 h-12 resize-none"
                />
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Weapons, Armor, Shields */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="space-y-2 p-3 rounded-lg bg-zinc-950/50 border border-zinc-800">
          <div className="flex justify-between items-center">
            <h3 className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">
              Weapons
            </h3>
            <button
              type="button"
              onClick={() =>
                setForm((prev) => ({
                  ...prev,
                  inventory: {
                    ...prev.inventory,
                    weapons: [
                      ...prev.inventory.weapons,
                      {
                        id: makeId('wpn'),
                        name: '',
                        weight: 'light',
                        traits: ['melee'],
                        baseDamage: getWeaponBaseDamage('light'),
                        range: 'Immediate',
                        equipped: true,
                        quantity: 1,
                      },
                    ],
                  },
                }))
              }
              className="text-[10px] text-violet-400 hover:text-violet-300"
            >
              + Add Weapon
            </button>
          </div>
          {!form.inventory.weapons.some(
            (w) => w.id === 'wpn_unarmed' || w.weight === 'unarmed'
          ) && (
            <div className="p-2 rounded bg-zinc-900/40 border border-zinc-800/80 flex flex-wrap items-center gap-1.5 text-[10px]">
              <span className="font-bold text-zinc-200">Unarmed</span>
              <span className="px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-300">Light</span>
              <span className="px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-400">Melee</span>
              <span className="font-bold text-orange-300">2 dmg</span>
              <span className="px-1.5 py-0.5 rounded bg-emerald-950/50 text-emerald-300 border border-emerald-900/60">
                First Action
              </span>
              <span className="text-zinc-600 ml-auto italic">Always available</span>
            </div>
          )}
          {form.inventory.weapons.map((w, i) => {
            const attackMode = getWeaponAttackMode(w);
            const categoryDamage = getWeaponBaseDamage(w.weight);
            const actionReminder = getWeaponActionReminder(w.weight);
            const isBuiltInUnarmed = w.id === 'wpn_unarmed';
            return (
              <div key={w.id} className="p-2 rounded bg-zinc-900/70 border border-zinc-800 space-y-1.5">
                <div className="flex items-center gap-1.5">
                  <input
                    value={w.name}
                    onChange={(e) =>
                      updateWeaponAt(i, (wpn) => ({ ...wpn, name: e.target.value }))
                    }
                    placeholder="Weapon Name"
                    className={`${inputCls} flex-1`}
                    disabled={isBuiltInUnarmed}
                  />
                  <select
                    value={w.weight}
                    onChange={(e) => {
                      const nextWeight = e.target.value as WeaponWeight;
                      updateWeaponAt(i, (wpn) => ({
                        ...wpn,
                        weight: nextWeight,
                        baseDamage: getWeaponBaseDamage(nextWeight),
                      }));
                    }}
                    className="bg-zinc-800 border border-zinc-700 rounded px-1.5 py-1 text-[10px]"
                    disabled={isBuiltInUnarmed}
                  >
                    <option value="light">Light (+1)</option>
                    <option value="medium">Medium</option>
                    <option value="heavy">Heavy</option>
                    <option value="unarmed">Unarmed (Light, +1)</option>
                  </select>
                  <span
                    className="px-1.5 py-1 rounded bg-zinc-800/80 border border-zinc-700 text-[10px] font-bold text-orange-300 whitespace-nowrap"
                    title="Damage is determined by weapon type"
                  >
                    {categoryDamage} dmg
                  </span>
                  {!isBuiltInUnarmed && (
                    <button
                      type="button"
                      onClick={() =>
                        setForm((prev) => ({
                          ...prev,
                          inventory: {
                            ...prev.inventory,
                            weapons: removeAt(prev.inventory.weapons, i),
                          },
                        }))
                      }
                      className="text-zinc-500 hover:text-red-400 text-base px-1"
                    >
                      &times;
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <select
                    value={attackMode}
                    onChange={(e) => {
                      const nextMode = e.target.value as 'melee' | 'ranged';
                      updateWeaponAt(i, (wpn) => ({
                        ...wpn,
                        traits: setWeaponAttackMode(wpn.traits, nextMode),
                      }));
                    }}
                    className="bg-zinc-800 border border-zinc-700 rounded px-1.5 py-0.5 text-[10px]"
                    disabled={isBuiltInUnarmed}
                  >
                    <option value="melee">Melee</option>
                    <option value="ranged">Ranged</option>
                  </select>
                  {attackMode === 'melee' && (
                    <select
                      value={w.attackStat ?? 'might'}
                      onChange={(e) =>
                        updateWeaponAt(i, (wpn) => ({
                          ...wpn,
                          attackStat: e.target.value as 'might' | 'speed',
                        }))
                      }
                      className="bg-zinc-800 border border-zinc-700 rounded px-1.5 py-0.5 text-[10px]"
                      title="OG-CRD: Choose Might or Speed for melee weapon attacks"
                    >
                      <option value="might">Might</option>
                      <option value="speed">Speed</option>
                    </select>
                  )}
                  {!isBuiltInUnarmed && (
                    <label
                      className="flex items-center gap-1 text-[10px] text-zinc-400 cursor-pointer"
                      title="Marks weapon as explosive (area attack, ranged)"
                    >
                      <input
                        type="checkbox"
                        checked={w.traits.includes('explosive')}
                        onChange={(e) =>
                          updateWeaponAt(i, (wpn) => {
                            const has = wpn.traits.includes('explosive');
                            if (e.target.checked && !has) {
                              return {
                                ...wpn,
                                traits: [...wpn.traits, 'explosive'],
                              };
                            }
                            if (!e.target.checked && has) {
                              return {
                                ...wpn,
                                traits: wpn.traits.filter((t) => t !== 'explosive'),
                              };
                            }
                            return wpn;
                          })
                        }
                        className="accent-amber-500"
                      />
                      Explosive (Area)
                    </label>
                  )}
                  {actionReminder && (
                    <span
                      className={`text-[9px] px-1.5 py-0.5 rounded border font-semibold ${
                        actionReminder === 'First Action'
                          ? 'bg-emerald-950/50 text-emerald-300 border-emerald-900/60'
                          : 'bg-amber-950/50 text-amber-300 border-amber-900/60'
                      }`}
                    >
                      {actionReminder}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </section>

        <section className="space-y-2 p-3 rounded-lg bg-zinc-950/50 border border-zinc-800">
          <div className="flex justify-between items-center">
            <h3 className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">
              Armor & Shields
            </h3>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() =>
                  setForm((prev) => ({
                    ...prev,
                    inventory: {
                      ...prev.inventory,
                      armor: [
                        ...prev.inventory.armor,
                        {
                          id: makeId('arm'),
                          name: '',
                          weight: 'light',
                          blockModifier: 1,
                          dodgePenalty: 1,
                          reducesWoundSeverity: true,
                          equipped: true,
                        },
                      ],
                    },
                  }))
                }
                className="text-[10px] text-violet-400 hover:text-violet-300"
              >
                + Armor
              </button>
              <button
                type="button"
                onClick={() =>
                  setForm((prev) => ({
                    ...prev,
                    inventory: {
                      ...prev.inventory,
                      shields: [
                        ...prev.inventory.shields,
                        {
                          id: makeId('shd'),
                          name: 'Shield',
                          equipped: true,
                          status: 'intact',
                        },
                      ],
                    },
                  }))
                }
                className="text-[10px] text-violet-400 hover:text-violet-300"
              >
                + Shield
              </button>
            </div>
          </div>

          {form.inventory.armor.map((a, i) => (
            <div key={a.id} className="p-2 rounded bg-zinc-900/70 border border-zinc-800 space-y-1">
              <div className="flex gap-1.5 items-center">
                <input
                  value={a.name}
                  onChange={(e) =>
                    updateArmorAt(i, (arm) => ({ ...arm, name: e.target.value }))
                  }
                  placeholder="Armor Name"
                  className={`${inputCls} flex-1`}
                />
                <select
                  value={a.weight}
                  onChange={(e) =>
                    updateArmorAt(i, (arm) => ({
                      ...arm,
                      weight: e.target.value as ArmorWeight,
                    }))
                  }
                  className="bg-zinc-800 border border-zinc-700 rounded px-1.5 py-1 text-[10px]"
                >
                  <option value="none">None</option>
                  <option value="light">Light</option>
                  <option value="medium">Medium</option>
                  <option value="heavy">Heavy</option>
                </select>
                <button
                  type="button"
                  onClick={() =>
                    setForm((prev) => ({
                      ...prev,
                      inventory: {
                        ...prev.inventory,
                        armor: removeAt(prev.inventory.armor, i),
                      },
                    }))
                  }
                  className="text-zinc-500 hover:text-red-400 text-base px-1"
                >
                  &times;
                </button>
              </div>
              <div className="flex gap-2 items-center text-[10px] text-zinc-400">
                <label className="flex items-center gap-1">
                  Block Mod:
                  <input
                    type="number"
                    value={a.blockModifier}
                    onChange={(e) =>
                      updateArmorAt(i, (arm) => ({
                        ...arm,
                        blockModifier: numVal(e.target.value),
                      }))
                    }
                    className="w-10 bg-zinc-800 border border-zinc-700 rounded px-1 py-0.5"
                  />
                </label>
                <label className="flex items-center gap-1">
                  Dodge Pen:
                  <input
                    type="number"
                    min={0}
                    value={a.dodgePenalty}
                    onChange={(e) =>
                      updateArmorAt(i, (arm) => ({
                        ...arm,
                        dodgePenalty: Math.max(0, numVal(e.target.value)),
                      }))
                    }
                    className="w-10 bg-zinc-800 border border-zinc-700 rounded px-1 py-0.5"
                  />
                </label>
                <label className="flex items-center gap-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={a.equipped}
                    onChange={(e) =>
                      updateArmorAt(i, (arm) => ({ ...arm, equipped: e.target.checked }))
                    }
                  />
                  Equipped
                </label>
              </div>
            </div>
          ))}

          {form.inventory.shields.map((s, i) => {
            const shieldMaxWounds = getShieldMaxWounds(form);
            const wounds = getShieldWounds(s, shieldMaxWounds);
            const status = deriveShieldStatus(wounds, shieldMaxWounds);
            const updateCount = (sev: 'minor' | 'moderate' | 'major', nextVal: number) => {
              const clamped = Math.max(0, Math.min(shieldMaxWounds[sev], nextVal));
              updateShieldAt(i, (shd) => {
                const nextWounds = { ...getShieldWounds(shd, shieldMaxWounds), [sev]: clamped };
                return {
                  ...shd,
                  wounds: nextWounds,
                  status: deriveShieldStatus(nextWounds, shieldMaxWounds),
                };
              });
            };
            return (
              <div key={s.id} className="p-2 rounded bg-zinc-900/70 border border-zinc-800 space-y-1.5">
                <div className="flex gap-1.5 items-center">
                  <input
                    value={s.name}
                    onChange={(e) =>
                      updateShieldAt(i, (shd) => ({ ...shd, name: e.target.value }))
                    }
                    placeholder="Shield Name"
                    className={`${inputCls} flex-1`}
                  />
                  <span
                    className={`text-[9px] uppercase font-bold px-1.5 py-0.5 rounded border ${
                      status === 'broken'
                        ? 'bg-red-950/70 border-red-700 text-red-300'
                        : status === 'damaged'
                          ? 'bg-amber-950/70 border-amber-700 text-amber-300'
                          : 'bg-emerald-950/70 border-emerald-700 text-emerald-300'
                    }`}
                  >
                    {status}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      updateShieldAt(i, (shd) => ({
                        ...shd,
                        wounds: { minor: 0, moderate: 0, major: 0 },
                        status: 'intact',
                      }))
                    }
                    className="text-[10px] text-zinc-400 hover:text-zinc-200 px-1"
                    title="Repair all shield wounds"
                  >
                    Reset
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setForm((prev) => ({
                        ...prev,
                        inventory: {
                          ...prev.inventory,
                          shields: removeAt(prev.inventory.shields, i),
                        },
                      }))
                    }
                    className="text-zinc-500 hover:text-red-400 text-base px-1"
                  >
                    &times;
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-3 text-[10px] text-zinc-400">
                  {(['minor', 'moderate', 'major'] as const).map((sev) => (
                    <div key={sev} className="flex items-center gap-1">
                      <span className="capitalize">{sev}:</span>
                      {Array.from({ length: shieldMaxWounds[sev] }).map((_, idx) => {
                        const filled = idx < wounds[sev];
                        return (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => updateCount(sev, filled ? idx : idx + 1)}
                            className={`w-3 h-3 rounded-sm border transition-colors ${
                              filled
                                ? sev === 'major'
                                  ? 'bg-red-500 border-red-400'
                                  : sev === 'moderate'
                                    ? 'bg-amber-500 border-amber-400'
                                    : 'bg-sky-500 border-sky-400'
                                : 'bg-zinc-800 border-zinc-600 hover:border-zinc-400'
                            }`}
                            aria-label={`Toggle shield ${sev} wound ${idx + 1}`}
                          />
                        );
                      })}
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </section>
      </div>

      {/* Cyphers & Artifacts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="space-y-2 p-3 rounded-lg bg-zinc-950/50 border border-zinc-800">
          <div className="flex justify-between items-center">
            <h3 className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">
              Cyphers
            </h3>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPickerKind('cypher')}
                className="text-[10px] text-emerald-400 hover:text-emerald-300"
              >
                Browse SRD
              </button>
              <button
                type="button"
                onClick={() =>
                  setForm((prev) => ({
                    ...prev,
                    cyphers: [
                      ...prev.cyphers,
                      { id: makeId('cyp'), name: '', kind: 'subtle', level: 1, effect: '' },
                    ],
                  }))
                }
                className="text-[10px] text-violet-400 hover:text-violet-300"
              >
                + Add Custom
              </button>
            </div>
          </div>
          {form.cyphers.map((c, i) => (
            <div key={c.id} className="p-2 rounded bg-zinc-900/70 border border-zinc-800 space-y-1">
              <div className="flex flex-wrap gap-1.5 items-center">
                <input
                  value={c.name}
                  onChange={(e) =>
                    updateCypherAt(i, (cyp) => ({ ...cyp, name: e.target.value }))
                  }
                  placeholder="Cypher Name"
                  className={`${inputCls} flex-1 min-w-[120px]`}
                />
                <select
                  value={c.kind}
                  onChange={(e) =>
                    updateCypherAt(i, (cyp) => ({ ...cyp, kind: e.target.value as CypherKind }))
                  }
                  className="bg-zinc-800 border border-zinc-700 rounded px-1.5 py-1 text-[10px]"
                >
                  <option value="subtle">Subtle</option>
                  <option value="manifest">Manifest</option>
                </select>
                <select
                  value={c.powerTier ?? ''}
                  onChange={(e) =>
                    updateCypherAt(i, (cyp) => ({
                      ...cyp,
                      powerTier: (e.target.value || undefined) as CypherPowerTier | undefined,
                    }))
                  }
                  title="2026 Power Tier (optional)"
                  className="bg-zinc-800 border border-zinc-700 rounded px-1.5 py-1 text-[10px]"
                >
                  <option value="">Tier —</option>
                  <option value="Low">Low</option>
                  <option value="Med">Med</option>
                  <option value="Adv">Adv</option>
                  <option value="High">High</option>
                  <option value="Ultra">Ultra</option>
                </select>
                <input
                  type="number"
                  min={1}
                  value={c.level}
                  onChange={(e) =>
                    updateCypherAt(i, (cyp) => ({ ...cyp, level: numVal(e.target.value, 1) }))
                  }
                  title="Level"
                  className="w-12 bg-zinc-800 border border-zinc-700 rounded px-1.5 py-1 text-xs"
                />
                <button
                  type="button"
                  onClick={() =>
                    setForm((prev) => ({ ...prev, cyphers: removeAt(prev.cyphers, i) }))
                  }
                  className="text-zinc-500 hover:text-red-400 text-base px-1"
                >
                  &times;
                </button>
              </div>
              <input
                value={c.form ?? ''}
                onChange={(e) =>
                  updateCypherAt(i, (cyp) => ({ ...cyp, form: e.target.value || undefined }))
                }
                placeholder="Form / item skin (optional)"
                className="w-full bg-zinc-800 border border-zinc-700 rounded px-2 py-1 text-[11px] text-zinc-200 placeholder-zinc-600 focus:outline-none focus:border-violet-500"
              />
              <textarea
                value={c.effect}
                onChange={(e) =>
                  updateCypherAt(i, (cyp) => ({ ...cyp, effect: e.target.value }))
                }
                placeholder="Effect"
                className="w-full bg-zinc-800 border border-zinc-700 rounded px-2 py-1 text-[11px] h-14 resize-y"
              />
            </div>
          ))}
        </section>

        <section className="space-y-2 p-3 rounded-lg bg-zinc-950/50 border border-zinc-800">
          <div className="flex justify-between items-center">
            <h3 className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">
              Artifacts
            </h3>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPickerKind('artifact')}
                className="text-[10px] text-emerald-400 hover:text-emerald-300"
              >
                Browse SRD
              </button>
              <button
                type="button"
                onClick={() =>
                  setForm((prev) => ({
                    ...prev,
                    artifacts: [
                      ...prev.artifacts,
                      {
                        id: makeId('art'),
                        name: '',
                        level: 1,
                        depletion: '1 in 1d20',
                        form: '',
                        effect: '',
                      },
                    ],
                  }))
                }
                className="text-[10px] text-violet-400 hover:text-violet-300"
              >
                + Add Custom
              </button>
            </div>
          </div>
          {form.artifacts.map((art, i) => (
            <div key={art.id} className="p-2 rounded bg-zinc-900/70 border border-zinc-800 space-y-1">
              <div className="flex gap-1.5 items-center">
                <input
                  value={art.name}
                  onChange={(e) =>
                    updateArtifactAt(i, (item) => ({ ...item, name: e.target.value }))
                  }
                  placeholder="Artifact Name"
                  className={`${inputCls} flex-1`}
                />
                <input
                  type="number"
                  min={1}
                  value={art.level}
                  onChange={(e) =>
                    updateArtifactAt(i, (item) => ({
                      ...item,
                      level: numVal(e.target.value, 1),
                    }))
                  }
                  title="Level"
                  className="w-12 bg-zinc-800 border border-zinc-700 rounded px-1.5 py-1 text-xs"
                />
                <input
                  value={art.depletion}
                  onChange={(e) =>
                    updateArtifactAt(i, (item) => ({ ...item, depletion: e.target.value }))
                  }
                  placeholder="1 in 1d20"
                  title="Depletion"
                  className="w-24 bg-zinc-800 border border-zinc-700 rounded px-1.5 py-1 text-[10px]"
                />
                <button
                  type="button"
                  onClick={() =>
                    setForm((prev) => ({ ...prev, artifacts: removeAt(prev.artifacts, i) }))
                  }
                  className="text-zinc-500 hover:text-red-400 text-base px-1"
                >
                  &times;
                </button>
              </div>
              <input
                value={art.form}
                onChange={(e) =>
                  updateArtifactAt(i, (item) => ({ ...item, form: e.target.value }))
                }
                placeholder="Form / appearance (optional)"
                className="w-full bg-zinc-800 border border-zinc-700 rounded px-2 py-1 text-[11px] text-zinc-200 placeholder-zinc-600 focus:outline-none focus:border-violet-500"
              />
              <textarea
                value={art.effect}
                onChange={(e) =>
                  updateArtifactAt(i, (item) => ({ ...item, effect: e.target.value }))
                }
                placeholder="Effect"
                className="w-full bg-zinc-800 border border-zinc-700 rounded px-2 py-1 text-[11px] h-14 resize-y"
              />
              <input
                value={art.quirk ?? ''}
                onChange={(e) =>
                  updateArtifactAt(i, (item) => ({
                    ...item,
                    quirk: e.target.value || undefined,
                  }))
                }
                placeholder="Quirk (optional)"
                className="w-full bg-zinc-800 border border-zinc-700 rounded px-2 py-1 text-[10px] text-amber-200 placeholder-zinc-600 focus:outline-none focus:border-amber-500"
              />
            </div>
          ))}
        </section>
      </div>

      {/* Gear, Active Effects & Notes */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="space-y-2 p-3 rounded-lg bg-zinc-950/50 border border-zinc-800">
          <div className="flex justify-between items-center">
            <h3 className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">
              Gear & Currency
            </h3>
            <button
              type="button"
              onClick={() =>
                setForm((prev) => ({
                  ...prev,
                  inventory: {
                    ...prev.inventory,
                    gear: [
                      ...prev.inventory.gear,
                      { id: makeId('gear'), name: '', quantity: 1, description: '' },
                    ],
                  },
                }))
              }
              className="text-[10px] text-violet-400 hover:text-violet-300"
            >
              + Add Gear
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Currency Unit">
              <input
                value={form.inventory.currency.unitName}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    inventory: {
                      ...prev.inventory,
                      currency: { ...prev.inventory.currency, unitName: e.target.value },
                    },
                  }))
                }
                className={inputCls}
              />
            </Field>
            <Field label="Amount">
              <input
                type="number"
                value={form.inventory.currency.amount}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    inventory: {
                      ...prev.inventory,
                      currency: { ...prev.inventory.currency, amount: numVal(e.target.value) },
                    },
                  }))
                }
                className={inputCls}
              />
            </Field>
          </div>
          {form.inventory.gear.map((g, i) => (
            <div key={g.id} className="flex gap-1.5 items-center">
              <input
                value={g.name}
                onChange={(e) =>
                  updateGearAt(i, (item) => ({ ...item, name: e.target.value }))
                }
                placeholder="Item name"
                className={`${inputCls} flex-1`}
              />
              <input
                type="number"
                min={1}
                value={g.quantity}
                onChange={(e) =>
                  updateGearAt(i, (item) => ({
                    ...item,
                    quantity: Math.max(1, numVal(e.target.value, 1)),
                  }))
                }
                className="w-12 bg-zinc-800 border border-zinc-700 rounded px-1.5 py-1 text-xs"
              />
              <button
                type="button"
                onClick={() =>
                  setForm((prev) => ({
                    ...prev,
                    inventory: {
                      ...prev.inventory,
                      gear: removeAt(prev.inventory.gear, i),
                    },
                  }))
                }
                className="text-zinc-500 hover:text-red-400 text-base px-1"
              >
                &times;
              </button>
            </div>
          ))}
        </section>

        <section className="space-y-2 p-3 rounded-lg bg-zinc-950/50 border border-zinc-800">
          <div className="flex justify-between items-center">
            <h3 className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">
              Followers (OG-CRD)
            </h3>
            <button
              type="button"
              onClick={() =>
                setForm((prev) => ({
                  ...prev,
                  followers: [
                    ...prev.followers,
                    {
                      id: makeId('fol'),
                      name: '',
                      level: 2,
                      role: '',
                      modifications: [],
                      healthOrWounds: '',
                      damage: undefined,
                      abilities: [],
                      notes: '',
                    },
                  ],
                }))
              }
              className="text-[10px] text-emerald-400 hover:text-emerald-300"
            >
              + Add Follower
            </button>
          </div>
          {form.followers.length === 0 && (
            <p className="text-[10px] text-zinc-600 italic">
              No followers. Defaults: Health = Lvl×3, Damage = Lvl, +1 asset (+2 at Lvl/mod 5+).
            </p>
          )}
          {form.followers.map((fol, i) => {
            const updateFol = (patch: Partial<typeof fol>) =>
              setForm((prev) => ({
                ...prev,
                followers: prev.followers.map((item, idx) =>
                  idx === i ? { ...item, ...patch } : item
                ),
              }));
            return (
              <div
                key={fol.id}
                className="p-2 rounded bg-zinc-900/70 border border-zinc-800 space-y-1.5"
              >
                <div className="flex gap-1.5 items-center">
                  <input
                    value={fol.name}
                    onChange={(e) => updateFol({ name: e.target.value })}
                    placeholder="Follower name"
                    className={`${inputCls} flex-1`}
                  />
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={fol.level}
                    onChange={(e) =>
                      updateFol({ level: Math.max(1, Math.min(10, numVal(e.target.value, 1))) })
                    }
                    className="w-14 bg-zinc-800 border border-zinc-700 rounded px-1.5 py-1 text-xs"
                    title="Follower level"
                  />
                  <input
                    value={fol.role}
                    onChange={(e) => updateFol({ role: e.target.value })}
                    placeholder="Role (e.g. Scout)"
                    className={`${inputCls} flex-1`}
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setForm((prev) => ({
                        ...prev,
                        followers: removeAt(prev.followers, i),
                      }))
                    }
                    className="text-zinc-500 hover:text-red-400 text-base px-1"
                    aria-label="Remove follower"
                  >
                    &times;
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  <input
                    value={fol.healthOrWounds ?? ''}
                    onChange={(e) => updateFol({ healthOrWounds: e.target.value })}
                    placeholder={`Health (default ${Math.max(1, fol.level) * 3})`}
                    className={inputCls}
                  />
                  <input
                    type="number"
                    min={0}
                    value={fol.damage ?? ''}
                    onChange={(e) =>
                      updateFol({
                        damage: e.target.value === '' ? undefined : Math.max(0, numVal(e.target.value)),
                      })
                    }
                    placeholder={`Damage (default ${Math.max(1, fol.level)})`}
                    className={inputCls}
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  <input
                    value={(fol.modifications ?? []).join(', ')}
                    onChange={(e) =>
                      updateFol({
                        modifications: e.target.value
                          .split(',')
                          .map((s) => s.trim())
                          .filter(Boolean),
                      })
                    }
                    placeholder="Modifications (comma-sep, e.g. Perception Lvl 5)"
                    className={inputCls}
                  />
                  <input
                    value={(fol.abilities ?? []).join(', ')}
                    onChange={(e) =>
                      updateFol({
                        abilities: e.target.value
                          .split(',')
                          .map((s) => s.trim())
                          .filter(Boolean),
                      })
                    }
                    placeholder="Abilities (comma-separated)"
                    className={inputCls}
                  />
                </div>
                <input
                  value={fol.notes ?? ''}
                  onChange={(e) => updateFol({ notes: e.target.value })}
                  placeholder="Notes"
                  className={inputCls}
                />
              </div>
            );
          })}
        </section>

        <section className="space-y-2 p-3 rounded-lg bg-zinc-950/50 border border-zinc-800">
          <div className="flex justify-between items-center">
            <h3 className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">
              Active Effects & Notes
            </h3>
            <button
              type="button"
              onClick={() =>
                setForm((prev) => ({
                  ...prev,
                  activeEffects: [
                    ...(prev.activeEffects ?? []),
                    {
                      id: makeId('eff'),
                      name: '',
                      description: '',
                      duration: 'until_ten_minute_recovery',
                      stepModifier: 0,
                    },
                  ],
                }))
              }
              className="text-[10px] text-violet-400 hover:text-violet-300"
            >
              + Add Effect
            </button>
          </div>
          {(form.activeEffects ?? []).map((eff, i) => (
            <div key={eff.id} className="flex gap-1.5 items-center">
              <input
                value={eff.name}
                onChange={(e) =>
                  updateActiveEffectAt(i, (item) => ({ ...item, name: e.target.value }))
                }
                placeholder="Effect name"
                className={`${inputCls} flex-1`}
              />
              <input
                type="number"
                value={eff.stepModifier ?? 0}
                onChange={(e) =>
                  updateActiveEffectAt(i, (item) => ({
                    ...item,
                    stepModifier: numVal(e.target.value),
                  }))
                }
                className="w-12 bg-zinc-800 border border-zinc-700 rounded px-1 py-1 text-xs"
                title="Step Modifier (+/-)"
              />
              <select
                value={eff.duration ?? 'special'}
                onChange={(e) =>
                  updateActiveEffectAt(i, (item) => ({
                    ...item,
                    duration: e.target.value as RecoveryLinkedDuration,
                  }))
                }
                className="bg-zinc-800 border border-zinc-700 rounded px-1 py-1 text-[10px]"
              >
                {(Object.keys(RECOVERY_LINKED_LABELS) as RecoveryLinkedDuration[]).map((d) => (
                  <option key={d} value={d}>
                    {RECOVERY_LINKED_LABELS[d]}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() =>
                  setForm((prev) => ({
                    ...prev,
                    activeEffects: removeAt(prev.activeEffects ?? [], i),
                  }))
                }
                className="text-zinc-500 hover:text-red-400 text-base px-1"
              >
                &times;
              </button>
            </div>
          ))}

          <Field label="Notes">
            <textarea
              value={form.notes ?? ''}
              onChange={(e) => setForm((prev) => ({ ...prev, notes: e.target.value }))}
              className="w-full bg-zinc-800 border border-zinc-700 rounded px-2 py-1 text-xs h-16 resize-y"
              placeholder="Background, connections, session notes..."
            />
          </Field>
        </section>
      </div>

      {isNew && (
        <div className="flex justify-end pt-1">
          <button
            type="submit"
            className="px-6 py-2 rounded-full bg-violet-600 text-white text-xs font-bold hover:bg-violet-500 transition-colors shadow-lg shadow-violet-900/20"
          >
            Create Character
          </button>
        </div>
      )}

      {pickerKind && (
        <CatalogPickerModal
          kind={pickerKind}
          characterGenre={form.genre}
          defaultApplyModifiers={isNew}
          onClose={() => setPickerKind(null)}
          onSelectDescriptor={(desc, applyModifiers) => {
            if (applyModifiers) {
              setForm((prev) => {
                const prevRef = prev.sentence.descriptor;
                const previousDescriptor =
                  prevRef?.name?.trim()
                    ? (crdPack?.descriptors.find((d) => d.id === prevRef.id) ??
                      csrdPack?.descriptors.find((d) => d.id === prevRef.id) ??
                      crdPack?.descriptors.find(
                        (d) => d.name.trim().toLowerCase() === prevRef.name.trim().toLowerCase()
                      ) ??
                      csrdPack?.descriptors.find(
                        (d) => d.name.trim().toLowerCase() === prevRef.name.trim().toLowerCase()
                      ))
                    : undefined;
                return applyDescriptorToCharacter(prev, desc, {
                  crdPack: crdPack ?? undefined,
                  previousDescriptor,
                });
              });
            } else {
              setForm((prev) => ({
                ...prev,
                sentence: {
                  ...prev.sentence,
                  descriptor: {
                    id: desc.id,
                    name: desc.name,
                    summary: desc.description,
                    sourcePack: desc.sourcePack,
                    ...(desc.conversionNotes ? { conversionNotes: desc.conversionNotes } : {}),
                    ...(desc.rawSourceText ? { rawSourceText: desc.rawSourceText } : {}),
                  },
                },
              }));
            }
          }}
          onSelectSpecies={(sp, applyModifiers) => {
            if (applyModifiers) {
              setForm((prev) => applySpeciesToCharacter(prev, sp, { crdPack }));
            } else {
              setForm((prev) => ({
                ...prev,
                sentence: {
                  ...prev.sentence,
                  species: {
                    id: sp.id,
                    name: sp.name,
                    summary: sp.summary,
                    sourcePack: sp.sourcePack,
                  },
                },
              }));
            }
          }}
          onSelectType={(tp, applyModifiers) => {
            setForm((prev) => ({
              ...prev,
              proficiencies: applyModifiers
                ? [...new Set([...prev.proficiencies, ...tp.proficiencies])]
                : prev.proficiencies,
              cypherLimit:
                applyModifiers && tp.cypherLimit
                  ? Math.max(prev.cypherLimit, tp.cypherLimit)
                  : prev.cypherLimit,
              wounds: applyModifiers
                ? {
                    ...prev.wounds,
                    minor: {
                      ...prev.wounds.minor,
                      max: Math.max(prev.wounds.minor.max, 3 + (tp.woundsBonus.minor || 0)),
                    },
                    moderate: {
                      ...prev.wounds.moderate,
                      max: Math.max(prev.wounds.moderate.max, 3 + (tp.woundsBonus.moderate || 0)),
                    },
                  }
                : prev.wounds,
              sentence: {
                ...prev.sentence,
                type: {
                  id: tp.id,
                  name: tp.name,
                  summary: tp.summary,
                  sourcePack: tp.sourcePack,
                  ...(tp.conversionNotes ? { conversionNotes: tp.conversionNotes } : {}),
                },
              },
            }));
          }}
          onSelectFocus={(fc) => {
            setForm((prev) => ({
              ...prev,
              sentence: {
                ...prev.sentence,
                focus: {
                  id: fc.id,
                  name: fc.name,
                  summary: fc.summary,
                  sourcePack: fc.sourcePack,
                  chosenNodeIds: prev.sentence.focus.chosenNodeIds ?? [],
                  ...(fc.conversionNotes ? { conversionNotes: fc.conversionNotes } : {}),
                },
              },
            }));
          }}
          onSelectSkill={(sk) => {
            setForm((prev) => ({
              ...prev,
              skills: [...prev.skills, catalogSkillToSkillEntry(sk)],
            }));
          }}
          onSelectAbility={(ab) => {
            setForm((prev) => ({
              ...prev,
              abilities: [
                ...prev.abilities,
                catalogAbilityToCharacterAbility(ab, { grantedBy: 'manual' }),
              ],
            }));
          }}
          onSelectCypher={(cyp, { rollLevel }) => {
            setForm((prev) => ({
              ...prev,
              cyphers: [
                ...prev.cyphers,
                catalogCypherToCypherItem(cyp, { genre: prev.genre, rollLevel }),
              ],
            }));
          }}
          onSelectArtifact={(art, { rollLevel, quirk }) => {
            setForm((prev) => ({
              ...prev,
              artifacts: [
                ...prev.artifacts,
                catalogArtifactToArtifactItem(art, { rollLevel, quirk }),
              ],
            }));
          }}
        />
      )}
    </form>
  );
}

const inputCls =
  'w-full bg-zinc-800 border border-zinc-700 rounded px-2 py-1 text-xs text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-violet-500 transition-colors';

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-0.5 flex-1">
      <label className="text-[9px] text-zinc-500 uppercase tracking-tighter block">{label}</label>
      {children}
    </div>
  );
}
