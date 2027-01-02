'use client';

import { useState } from 'react';
import {
  AbilityActionType,
  AttackTargetKind,
  CypherCharacter,
  DefenseKind,
  ProficiencyCategory,
  RecoveryDuration,
  RecoveryLinkedDuration,
  SkillLevel,
  StatName,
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
  makeId,
} from '../../lib/cypherRules';

import {
  applyDescriptorToCharacter,
  applySpeciesToCharacter,
  applyTypeToCharacter,
  catalogAbilityToCharacterAbility,
  catalogArtifactToArtifactItem,
  catalogCypherToCypherItem,
  catalogSkillToSkillEntry,
} from '../../lib/cypherCatalog';
import { computeCharacterSheetModifiers } from '../../lib/sheetModifiers';
import {
  EDITOR_INPUT_CLS as inputCls,
  needsLegacyCatalog as checkNeedsLegacyCatalog,
} from '../constants';
import { useCypherCatalog } from '../hooks/useCypherCatalog';
import {
  CatalogPickerModal,
  type CatalogPickerKind,
} from './CatalogPickerModal';
import { Field, numVal, removeAt, replaceAt } from './editor/editorUtils';
import { EquipmentEditorSection } from './editor/EquipmentEditorSection';
import { CyphersArtifactsEditorSection } from './editor/CyphersArtifactsEditorSection';
import { GearEffectsNotesEditorSection } from './editor/GearEffectsNotesEditorSection';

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
  const needsLegacyCatalog = checkNeedsLegacyCatalog(form);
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

      <EquipmentEditorSection form={form} setForm={setForm} />

      <CyphersArtifactsEditorSection
        form={form}
        setForm={setForm}
        setPickerKind={setPickerKind}
      />

      <GearEffectsNotesEditorSection form={form} setForm={setForm} />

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
          onSelectDescriptor={(desc, applyModifiers, opts) => {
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
                  chosenPoolStat: opts?.chosenPoolStat,
                  chosenSkill: opts?.chosenSkill,
                  crdPack: crdPack ?? undefined,
                  previousDescriptor,
                  previousDescriptorRef: prevRef,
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
          onSelectSpecies={(sp, applyModifiers, opts) => {
            if (applyModifiers) {
              setForm((prev) => {
                const prevSpRef = prev.sentence.species;
                const previousSpecies =
                  prevSpRef?.name?.trim()
                    ? (crdPack?.species.find((s) => s.id === prevSpRef.id) ??
                      crdPack?.species.find(
                        (s) => s.name.trim().toLowerCase() === prevSpRef.name.trim().toLowerCase()
                      ))
                    : undefined;
                return applySpeciesToCharacter(prev, sp, {
                  chosenSkill: opts?.chosenSkill,
                  crdPack,
                  previousSpecies,
                  previousSpeciesRef: prevSpRef,
                });
              });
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
          onSelectType={(tp, applyModifiers, opts) => {
            if (applyModifiers) {
              setForm((prev) => {
                const prevTypeRef = prev.sentence.type;
                const previousType =
                  prevTypeRef?.name?.trim()
                    ? (crdPack?.types.find((t) => t.id === prevTypeRef.id) ??
                      csrdPack?.types.find((t) => t.id === prevTypeRef.id) ??
                      crdPack?.types.find(
                        (t) => t.name.trim().toLowerCase() === prevTypeRef.name.trim().toLowerCase()
                      ) ??
                      csrdPack?.types.find(
                        (t) => t.name.trim().toLowerCase() === prevTypeRef.name.trim().toLowerCase()
                      ))
                    : undefined;
                const prevSpRef = prev.sentence.species;
                const previousSpecies =
                  prevSpRef?.name?.trim()
                    ? (crdPack?.species.find((s) => s.id === prevSpRef.id) ??
                      crdPack?.species.find(
                        (s) => s.name.trim().toLowerCase() === prevSpRef.name.trim().toLowerCase()
                      ))
                    : undefined;
                return applyTypeToCharacter(prev, tp, {
                  previousType,
                  previousSpecies,
                  chosenEdgeStat: opts?.chosenEdgeStat,
                  applyStatsAndAbilities: isNew || Boolean(previousType),
                  crdPack,
                  csrdPack,
                });
              });
            } else {
              setForm((prev) => ({
                ...prev,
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
            }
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

