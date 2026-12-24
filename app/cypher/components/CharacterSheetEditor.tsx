'use client';

import { useState } from 'react';
import {
  AbilityActionType,
  ArmorWeight,
  AttackTargetKind,
  CypherCharacter,
  CypherKind,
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
  getWeaponActionReminder,
  getWeaponAttackMode,
  getWeaponBaseDamage,
  makeId,
  setWeaponAttackMode,
} from '../../lib/cypherRules';

interface CharacterSheetEditorProps {
  character: CypherCharacter;
  onSave: (char: CypherCharacter) => void;
  isNew?: boolean;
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
}: CharacterSheetEditorProps) {
  const [form, setForm] = useState<CypherCharacter>(character);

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

  const numVal = (v: string, fallback = 0) => {
    const parsed = parseInt(v, 10);
    return isNaN(parsed) ? fallback : parsed;
  };

  return (
    <div className="space-y-5 text-xs">
      {/* Identity & Sentence */}
      <section className="space-y-2.5 p-3 rounded-lg bg-zinc-950/50 border border-zinc-800">
        <h3 className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">
          Identity & Character Sentence
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <Field label="Name">
            <input
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className={inputCls}
              placeholder="Character name"
            />
          </Field>
          <Field label="Genre">
            <select
              value={form.genre}
              onChange={(e) => setForm({ ...form, genre: e.target.value })}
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
              onChange={(e) => setForm({ ...form, playerName: e.target.value })}
              className={inputCls}
            />
          </Field>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
          <Field label="Descriptor">
            <input
              value={form.sentence.descriptor.name}
              onChange={(e) =>
                setForm({
                  ...form,
                  sentence: {
                    ...form.sentence,
                    descriptor: { ...form.sentence.descriptor, name: e.target.value },
                  },
                })
              }
              className={inputCls}
              placeholder="e.g. Clever"
            />
          </Field>
          <Field label="Species (Optional)">
            <input
              value={form.sentence.species?.name ?? ''}
              onChange={(e) =>
                setForm({
                  ...form,
                  sentence: {
                    ...form.sentence,
                    species: e.target.value
                      ? { id: form.sentence.species?.id ?? makeId('sp'), name: e.target.value }
                      : undefined,
                  },
                })
              }
              className={inputCls}
              placeholder="Optional"
            />
          </Field>
          <Field label="Type">
            <input
              value={form.sentence.type.name}
              onChange={(e) =>
                setForm({
                  ...form,
                  sentence: {
                    ...form.sentence,
                    type: { ...form.sentence.type, name: e.target.value },
                  },
                })
              }
              className={inputCls}
              placeholder="e.g. Explorer"
            />
          </Field>
          <Field label="Focus">
            <input
              value={form.sentence.focus.name}
              onChange={(e) =>
                setForm({
                  ...form,
                  sentence: {
                    ...form.sentence,
                    focus: { ...form.sentence.focus, name: e.target.value },
                  },
                })
              }
              className={inputCls}
              placeholder="e.g. Bears a Halo of Fire"
            />
          </Field>
        </div>
      </section>

      {/* Stats, Tier, Effort, Wounds, XP, Resource Points */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="space-y-2.5 p-3 rounded-lg bg-zinc-950/50 border border-zinc-800">
          <h3 className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">
            Stat Pools & Edges
          </h3>
          {(['might', 'speed', 'intellect'] as StatName[]).map((s) => (
            <div key={s} className="grid grid-cols-4 gap-2 items-end">
              <div className="font-bold capitalize text-zinc-300 pb-1.5">{s}</div>
              <Field label="Current">
                <input
                  type="number"
                  value={form.stats[s].currentPool}
                  onChange={(e) => updateStat(s, 'currentPool', numVal(e.target.value))}
                  className={inputCls}
                />
              </Field>
              <Field label="Max">
                <input
                  type="number"
                  value={form.stats[s].maxPool}
                  onChange={(e) => updateStat(s, 'maxPool', numVal(e.target.value))}
                  className={inputCls}
                />
              </Field>
              <Field label="Edge">
                <input
                  type="number"
                  value={form.stats[s].edge}
                  onChange={(e) => updateStat(s, 'edge', numVal(e.target.value))}
                  className={inputCls}
                />
              </Field>
            </div>
          ))}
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
                onChange={(e) => setForm({ ...form, tier: clampTier(numVal(e.target.value, 1)) })}
                className={inputCls}
              />
            </Field>
            <Field label="Max Effort">
              <input
                type="number"
                min={1}
                value={form.maxEffort}
                onChange={(e) => setForm({ ...form, maxEffort: Math.max(1, numVal(e.target.value, 1)) })}
                className={inputCls}
              />
            </Field>
            <Field label="Cypher Lim">
              <input
                type="number"
                min={0}
                value={form.cypherLimit}
                onChange={(e) => setForm({ ...form, cypherLimit: Math.max(0, numVal(e.target.value, 2)) })}
                className={inputCls}
              />
            </Field>
            <Field label="XP">
              <input
                type="number"
                min={0}
                value={form.advancement.xpCurrent}
                onChange={(e) =>
                  setForm({
                    ...form,
                    advancement: {
                      ...form.advancement,
                      xpCurrent: Math.max(0, numVal(e.target.value)),
                    },
                  })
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
                  setForm({
                    ...form,
                    advancement: {
                      ...form.advancement,
                      resourcePoints: Math.max(0, numVal(e.target.value)),
                    },
                  })
                }
                className={inputCls}
              />
            </Field>
            <Field label="Rec. Bonus">
              <input
                type="number"
                value={form.recoveries.bonus}
                onChange={(e) =>
                  setForm({
                    ...form,
                    recoveries: { ...form.recoveries, bonus: numVal(e.target.value) },
                  })
                }
                className={inputCls}
              />
            </Field>
          </div>

          {form.genre === 'superheroes' && (
            <div className="w-32">
              <Field label="Superhero Rank (1-5)">
                <input
                  type="number"
                  min={1}
                  max={5}
                  value={form.superheroRank ?? 1}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      superheroRank: Math.max(1, Math.min(5, numVal(e.target.value, 1))),
                    })
                  }
                  className={inputCls}
                />
              </Field>
            </div>
          )}

          <div className="grid grid-cols-3 gap-2 pt-1">
            {(['minor', 'moderate', 'major'] as const).map((sev) => (
              <div key={sev} className="flex items-end gap-1">
                <Field label={`${sev} cur`}>
                  <input
                    type="number"
                    min={0}
                    value={form.wounds[sev].current}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        wounds: {
                          ...form.wounds,
                          [sev]: { ...form.wounds[sev], current: Math.max(0, numVal(e.target.value)) },
                        },
                      })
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
                      setForm({
                        ...form,
                        wounds: {
                          ...form.wounds,
                          [sev]: { ...form.wounds[sev], max: Math.max(1, numVal(e.target.value, 3)) },
                        },
                      })
                    }
                    className={inputCls}
                  />
                </Field>
              </div>
            ))}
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
                  const slots = [...form.recoveries.slots];
                  slots[idx] = {
                    ...slots[idx],
                    duration,
                    label: RECOVERY_DURATION_LABELS[duration],
                  };
                  setForm({ ...form, recoveries: { ...form.recoveries, slots } });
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
            <button
              type="button"
              onClick={() =>
                setForm({
                  ...form,
                  skills: [
                    ...form.skills,
                    {
                      id: makeId('sk'),
                      name: '',
                      level: 'trained',
                      isTierRestricted: false,
                      isCombatSkill: false,
                      defaultStat: 'intellect',
                    },
                  ],
                })
              }
              className="text-[10px] text-violet-400 hover:text-violet-300"
            >
              + Add Skill
            </button>
          </div>
          <div className="space-y-2">
            {form.skills.map((s, i) => (
              <div key={s.id} className="p-2 rounded bg-zinc-900/70 border border-zinc-800 space-y-1.5">
                <div className="flex gap-1.5 items-center">
                  <input
                    value={s.name}
                    onChange={(e) => {
                      const skills = [...form.skills];
                      skills[i] = { ...s, name: e.target.value };
                      setForm({ ...form, skills });
                    }}
                    placeholder="Skill Name"
                    className={`${inputCls} flex-1`}
                  />
                  <select
                    value={s.level}
                    onChange={(e) => {
                      const skills = [...form.skills];
                      skills[i] = { ...s, level: e.target.value as SkillLevel };
                      setForm({ ...form, skills });
                    }}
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
                      setForm({ ...form, skills: form.skills.filter((_, idx) => idx !== i) })
                    }
                    className="text-zinc-500 hover:text-red-400 text-base px-1"
                  >
                    &times;
                  </button>
                </div>
                <div className="flex flex-wrap gap-2 items-center text-[10px] text-zinc-400">
                  <select
                    value={s.defaultStat ?? 'intellect'}
                    onChange={(e) => {
                      const skills = [...form.skills];
                      skills[i] = { ...s, defaultStat: e.target.value as StatName };
                      setForm({ ...form, skills });
                    }}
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
                      const skills = [...form.skills];
                      if (val === 'none') {
                        skills[i] = { ...s, specialization: undefined, isCombatSkill: false };
                      } else if (val === 'attack') {
                        skills[i] = {
                          ...s,
                          isCombatSkill: true,
                          isTierRestricted: true,
                          specialization: { kind: 'attack', target: 'light_bladed' },
                        };
                      } else if (val === 'defense') {
                        skills[i] = {
                          ...s,
                          isCombatSkill: true,
                          isTierRestricted: true,
                          specialization: { kind: 'defense', target: 'dodge' },
                        };
                      } else {
                        skills[i] = {
                          ...s,
                          specialization: { kind: 'subskill', label: '' },
                        };
                      }
                      setForm({ ...form, skills });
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
                      onChange={(e) => {
                        const skills = [...form.skills];
                        skills[i] = {
                          ...s,
                          specialization: {
                            kind: 'attack',
                            target: e.target.value as AttackTargetKind,
                          },
                        };
                        setForm({ ...form, skills });
                      }}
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
                      onChange={(e) => {
                        const skills = [...form.skills];
                        skills[i] = {
                          ...s,
                          specialization: {
                            kind: 'defense',
                            target: e.target.value as DefenseKind,
                          },
                        };
                        setForm({ ...form, skills });
                      }}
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
                      onChange={(e) => {
                        const skills = [...form.skills];
                        skills[i] = { ...s, isTierRestricted: e.target.checked };
                        setForm({ ...form, skills });
                      }}
                    />
                    Tier-restr.
                  </label>
                  {s.isTierRestricted && (
                    <label className="flex items-center gap-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={!!s.tierRestrictionBypassed}
                        onChange={(e) => {
                          const skills = [...form.skills];
                          skills[i] = { ...s, tierRestrictionBypassed: e.target.checked };
                          setForm({ ...form, skills });
                        }}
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
            <button
              type="button"
              onClick={() =>
                setForm({
                  ...form,
                  abilities: [
                    ...form.abilities,
                    {
                      id: makeId('ab'),
                      name: '',
                      actionType: 'action',
                      cost: { stat: 'intellect', amount: 0 },
                      duration: 'instant',
                      description: '',
                    },
                  ],
                })
              }
              className="text-[10px] text-violet-400 hover:text-violet-300"
            >
              + Add Ability
            </button>
          </div>
          <div className="space-y-2">
            {form.abilities.map((a, i) => (
              <div key={a.id} className="p-2 rounded bg-zinc-900/70 border border-zinc-800 space-y-1.5">
                <div className="flex gap-1.5 items-center">
                  <input
                    value={a.name}
                    onChange={(e) => {
                      const abilities = [...form.abilities];
                      abilities[i] = { ...a, name: e.target.value };
                      setForm({ ...form, abilities });
                    }}
                    placeholder="Ability Name"
                    className={`${inputCls} flex-1`}
                  />
                  <input
                    type="number"
                    min={0}
                    value={a.cost?.amount ?? 0}
                    onChange={(e) => {
                      const abilities = [...form.abilities];
                      abilities[i] = {
                        ...a,
                        cost: { stat: a.cost?.stat ?? 'intellect', amount: numVal(e.target.value) },
                      };
                      setForm({ ...form, abilities });
                    }}
                    className="w-14 bg-zinc-800 border border-zinc-700 rounded px-1.5 py-1 text-xs"
                    placeholder="Cost"
                  />
                  <select
                    value={a.cost?.stat ?? 'intellect'}
                    onChange={(e) => {
                      const abilities = [...form.abilities];
                      abilities[i] = {
                        ...a,
                        cost: {
                          stat: e.target.value as StatName,
                          amount: a.cost?.amount ?? 0,
                        },
                      };
                      setForm({ ...form, abilities });
                    }}
                    className="bg-zinc-800 border border-zinc-700 rounded px-1 py-1 text-[10px]"
                  >
                    <option value="might">MGT</option>
                    <option value="speed">SPD</option>
                    <option value="intellect">INT</option>
                  </select>
                  <button
                    type="button"
                    onClick={() =>
                      setForm({ ...form, abilities: form.abilities.filter((_, idx) => idx !== i) })
                    }
                    className="text-zinc-500 hover:text-red-400 text-base px-1"
                  >
                    &times;
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5 text-[10px]">
                  <select
                    value={a.actionType}
                    onChange={(e) => {
                      const abilities = [...form.abilities];
                      abilities[i] = { ...a, actionType: e.target.value as AbilityActionType };
                      setForm({ ...form, abilities });
                    }}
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
                    onChange={(e) => {
                      const abilities = [...form.abilities];
                      abilities[i] = {
                        ...a,
                        duration: e.target.value as RecoveryLinkedDuration,
                      };
                      setForm({ ...form, abilities });
                    }}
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
                    onChange={(e) => {
                      const abilities = [...form.abilities];
                      abilities[i] = { ...a, selectedChoice: e.target.value };
                      setForm({ ...form, abilities });
                    }}
                    placeholder="Held choice (e.g. cypher)"
                    className="flex-1 min-w-[120px] bg-zinc-800 border border-zinc-700 rounded px-1.5 py-0.5"
                  />
                </div>
                <textarea
                  value={a.description}
                  onChange={(e) => {
                    const abilities = [...form.abilities];
                    abilities[i] = { ...a, description: e.target.value };
                    setForm({ ...form, abilities });
                  }}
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
                setForm({
                  ...form,
                  inventory: {
                    ...form.inventory,
                    weapons: [
                      ...form.inventory.weapons,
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
                })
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
              <span className="text-zinc-500">Immediate</span>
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
                    onChange={(e) => {
                      const weapons = [...form.inventory.weapons];
                      weapons[i] = { ...w, name: e.target.value };
                      setForm({ ...form, inventory: { ...form.inventory, weapons } });
                    }}
                    placeholder="Weapon Name"
                    className={`${inputCls} flex-1`}
                    disabled={isBuiltInUnarmed}
                  />
                  <select
                    value={w.weight}
                    onChange={(e) => {
                      const nextWeight = e.target.value as WeaponWeight;
                      const weapons = [...form.inventory.weapons];
                      weapons[i] = {
                        ...w,
                        weight: nextWeight,
                        baseDamage: getWeaponBaseDamage(nextWeight),
                      };
                      setForm({ ...form, inventory: { ...form.inventory, weapons } });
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
                        setForm({
                          ...form,
                          inventory: {
                            ...form.inventory,
                            weapons: form.inventory.weapons.filter((_, idx) => idx !== i),
                          },
                        })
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
                      const weapons = [...form.inventory.weapons];
                      weapons[i] = {
                        ...w,
                        traits: setWeaponAttackMode(w.traits, nextMode),
                        range:
                          nextMode === 'melee'
                            ? 'Immediate'
                            : w.range === 'Immediate'
                              ? ''
                              : w.range,
                      };
                      setForm({ ...form, inventory: { ...form.inventory, weapons } });
                    }}
                    className="bg-zinc-800 border border-zinc-700 rounded px-1.5 py-0.5 text-[10px]"
                    disabled={isBuiltInUnarmed}
                  >
                    <option value="melee">Melee</option>
                    <option value="ranged">Ranged</option>
                  </select>
                  {attackMode === 'ranged' ? (
                    <input
                      value={w.range}
                      onChange={(e) => {
                        const weapons = [...form.inventory.weapons];
                        weapons[i] = { ...w, range: e.target.value };
                        setForm({ ...form, inventory: { ...form.inventory, weapons } });
                      }}
                      placeholder="Max Range (e.g. Short)"
                      className="w-36 bg-zinc-800 border border-zinc-700 rounded px-2 py-0.5 text-[10px]"
                    />
                  ) : (
                    <span className="text-[10px] text-zinc-500 px-1">Immediate range</span>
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
                  setForm({
                    ...form,
                    inventory: {
                      ...form.inventory,
                      armor: [
                        ...form.inventory.armor,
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
                  })
                }
                className="text-[10px] text-violet-400 hover:text-violet-300"
              >
                + Armor
              </button>
              <button
                type="button"
                onClick={() =>
                  setForm({
                    ...form,
                    inventory: {
                      ...form.inventory,
                      shields: [
                        ...form.inventory.shields,
                        {
                          id: makeId('shd'),
                          name: 'Shield',
                          equipped: true,
                          status: 'intact',
                        },
                      ],
                    },
                  })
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
                  onChange={(e) => {
                    const armor = [...form.inventory.armor];
                    armor[i] = { ...a, name: e.target.value };
                    setForm({ ...form, inventory: { ...form.inventory, armor } });
                  }}
                  placeholder="Armor Name"
                  className={`${inputCls} flex-1`}
                />
                <select
                  value={a.weight}
                  onChange={(e) => {
                    const armor = [...form.inventory.armor];
                    armor[i] = { ...a, weight: e.target.value as ArmorWeight };
                    setForm({ ...form, inventory: { ...form.inventory, armor } });
                  }}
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
                    setForm({
                      ...form,
                      inventory: {
                        ...form.inventory,
                        armor: form.inventory.armor.filter((_, idx) => idx !== i),
                      },
                    })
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
                    onChange={(e) => {
                      const armor = [...form.inventory.armor];
                      armor[i] = { ...a, blockModifier: numVal(e.target.value) };
                      setForm({ ...form, inventory: { ...form.inventory, armor } });
                    }}
                    className="w-10 bg-zinc-800 border border-zinc-700 rounded px-1 py-0.5"
                  />
                </label>
                <label className="flex items-center gap-1">
                  Dodge Pen:
                  <input
                    type="number"
                    min={0}
                    value={a.dodgePenalty}
                    onChange={(e) => {
                      const armor = [...form.inventory.armor];
                      armor[i] = { ...a, dodgePenalty: Math.max(0, numVal(e.target.value)) };
                      setForm({ ...form, inventory: { ...form.inventory, armor } });
                    }}
                    className="w-10 bg-zinc-800 border border-zinc-700 rounded px-1 py-0.5"
                  />
                </label>
                <label className="flex items-center gap-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={a.equipped}
                    onChange={(e) => {
                      const armor = [...form.inventory.armor];
                      armor[i] = { ...a, equipped: e.target.checked };
                      setForm({ ...form, inventory: { ...form.inventory, armor } });
                    }}
                  />
                  Equipped
                </label>
              </div>
            </div>
          ))}

          {form.inventory.shields.map((s, i) => (
            <div key={s.id} className="flex gap-1.5 items-center p-2 rounded bg-zinc-900/70 border border-zinc-800">
              <input
                value={s.name}
                onChange={(e) => {
                  const shields = [...form.inventory.shields];
                  shields[i] = { ...s, name: e.target.value };
                  setForm({ ...form, inventory: { ...form.inventory, shields } });
                }}
                placeholder="Shield Name"
                className={`${inputCls} flex-1`}
              />
              <select
                value={s.status}
                onChange={(e) => {
                  const shields = [...form.inventory.shields];
                  shields[i] = {
                    ...s,
                    status: e.target.value as 'intact' | 'damaged' | 'broken',
                  };
                  setForm({ ...form, inventory: { ...form.inventory, shields } });
                }}
                className="bg-zinc-800 border border-zinc-700 rounded px-1.5 py-1 text-[10px]"
              >
                <option value="intact">Intact</option>
                <option value="damaged">Damaged</option>
                <option value="broken">Broken</option>
              </select>
              <button
                type="button"
                onClick={() =>
                  setForm({
                    ...form,
                    inventory: {
                      ...form.inventory,
                      shields: form.inventory.shields.filter((_, idx) => idx !== i),
                    },
                  })
                }
                className="text-zinc-500 hover:text-red-400 text-base px-1"
              >
                &times;
              </button>
            </div>
          ))}
        </section>
      </div>

      {/* Cyphers & Artifacts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="space-y-2 p-3 rounded-lg bg-zinc-950/50 border border-zinc-800">
          <div className="flex justify-between items-center">
            <h3 className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">
              Cyphers
            </h3>
            <button
              type="button"
              onClick={() =>
                setForm({
                  ...form,
                  cyphers: [
                    ...form.cyphers,
                    { id: makeId('cyp'), name: '', kind: 'subtle', level: 1, effect: '' },
                  ],
                })
              }
              className="text-[10px] text-violet-400 hover:text-violet-300"
            >
              + Add Cypher
            </button>
          </div>
          {form.cyphers.map((c, i) => (
            <div key={c.id} className="p-2 rounded bg-zinc-900/70 border border-zinc-800 space-y-1">
              <div className="flex gap-1.5 items-center">
                <input
                  value={c.name}
                  onChange={(e) => {
                    const cyphers = [...form.cyphers];
                    cyphers[i] = { ...c, name: e.target.value };
                    setForm({ ...form, cyphers });
                  }}
                  placeholder="Cypher Name"
                  className={`${inputCls} flex-1`}
                />
                <select
                  value={c.kind}
                  onChange={(e) => {
                    const cyphers = [...form.cyphers];
                    cyphers[i] = { ...c, kind: e.target.value as CypherKind };
                    setForm({ ...form, cyphers });
                  }}
                  className="bg-zinc-800 border border-zinc-700 rounded px-1.5 py-1 text-[10px]"
                >
                  <option value="subtle">Subtle</option>
                  <option value="manifest">Manifest</option>
                </select>
                <input
                  type="number"
                  min={1}
                  value={c.level}
                  onChange={(e) => {
                    const cyphers = [...form.cyphers];
                    cyphers[i] = { ...c, level: numVal(e.target.value, 1) };
                    setForm({ ...form, cyphers });
                  }}
                  className="w-12 bg-zinc-800 border border-zinc-700 rounded px-1.5 py-1 text-xs"
                />
                <button
                  type="button"
                  onClick={() =>
                    setForm({ ...form, cyphers: form.cyphers.filter((_, idx) => idx !== i) })
                  }
                  className="text-zinc-500 hover:text-red-400 text-base px-1"
                >
                  &times;
                </button>
              </div>
              <textarea
                value={c.effect}
                onChange={(e) => {
                  const cyphers = [...form.cyphers];
                  cyphers[i] = { ...c, effect: e.target.value };
                  setForm({ ...form, cyphers });
                }}
                placeholder="Effect"
                className="w-full bg-zinc-800 border border-zinc-700 rounded px-2 py-1 text-[11px] h-10 resize-none"
              />
            </div>
          ))}
        </section>

        <section className="space-y-2 p-3 rounded-lg bg-zinc-950/50 border border-zinc-800">
          <div className="flex justify-between items-center">
            <h3 className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">
              Artifacts
            </h3>
            <button
              type="button"
              onClick={() =>
                setForm({
                  ...form,
                  artifacts: [
                    ...form.artifacts,
                    {
                      id: makeId('art'),
                      name: '',
                      level: 1,
                      depletion: '1 in 1d20',
                      form: '',
                      effect: '',
                    },
                  ],
                })
              }
              className="text-[10px] text-violet-400 hover:text-violet-300"
            >
              + Add Artifact
            </button>
          </div>
          {form.artifacts.map((art, i) => (
            <div key={art.id} className="p-2 rounded bg-zinc-900/70 border border-zinc-800 space-y-1">
              <div className="flex gap-1.5 items-center">
                <input
                  value={art.name}
                  onChange={(e) => {
                    const artifacts = [...form.artifacts];
                    artifacts[i] = { ...art, name: e.target.value };
                    setForm({ ...form, artifacts });
                  }}
                  placeholder="Artifact Name"
                  className={`${inputCls} flex-1`}
                />
                <input
                  type="number"
                  min={1}
                  value={art.level}
                  onChange={(e) => {
                    const artifacts = [...form.artifacts];
                    artifacts[i] = { ...art, level: numVal(e.target.value, 1) };
                    setForm({ ...form, artifacts });
                  }}
                  className="w-12 bg-zinc-800 border border-zinc-700 rounded px-1.5 py-1 text-xs"
                />
                <input
                  value={art.depletion}
                  onChange={(e) => {
                    const artifacts = [...form.artifacts];
                    artifacts[i] = { ...art, depletion: e.target.value };
                    setForm({ ...form, artifacts });
                  }}
                  placeholder="1 in 1d20"
                  className="w-24 bg-zinc-800 border border-zinc-700 rounded px-1.5 py-1 text-[10px]"
                />
                <button
                  type="button"
                  onClick={() =>
                    setForm({ ...form, artifacts: form.artifacts.filter((_, idx) => idx !== i) })
                  }
                  className="text-zinc-500 hover:text-red-400 text-base px-1"
                >
                  &times;
                </button>
              </div>
              <textarea
                value={art.effect}
                onChange={(e) => {
                  const artifacts = [...form.artifacts];
                  artifacts[i] = { ...art, effect: e.target.value };
                  setForm({ ...form, artifacts });
                }}
                placeholder="Effect"
                className="w-full bg-zinc-800 border border-zinc-700 rounded px-2 py-1 text-[11px] h-10 resize-none"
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
                setForm({
                  ...form,
                  inventory: {
                    ...form.inventory,
                    gear: [
                      ...form.inventory.gear,
                      { id: makeId('gear'), name: '', quantity: 1, description: '' },
                    ],
                  },
                })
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
                  setForm({
                    ...form,
                    inventory: {
                      ...form.inventory,
                      currency: { ...form.inventory.currency, unitName: e.target.value },
                    },
                  })
                }
                className={inputCls}
              />
            </Field>
            <Field label="Amount">
              <input
                type="number"
                value={form.inventory.currency.amount}
                onChange={(e) =>
                  setForm({
                    ...form,
                    inventory: {
                      ...form.inventory,
                      currency: { ...form.inventory.currency, amount: numVal(e.target.value) },
                    },
                  })
                }
                className={inputCls}
              />
            </Field>
          </div>
          {form.inventory.gear.map((g, i) => (
            <div key={g.id} className="flex gap-1.5 items-center">
              <input
                value={g.name}
                onChange={(e) => {
                  const gear = [...form.inventory.gear];
                  gear[i] = { ...g, name: e.target.value };
                  setForm({ ...form, inventory: { ...form.inventory, gear } });
                }}
                placeholder="Item name"
                className={`${inputCls} flex-1`}
              />
              <input
                type="number"
                min={1}
                value={g.quantity}
                onChange={(e) => {
                  const gear = [...form.inventory.gear];
                  gear[i] = { ...g, quantity: Math.max(1, numVal(e.target.value, 1)) };
                  setForm({ ...form, inventory: { ...form.inventory, gear } });
                }}
                className="w-12 bg-zinc-800 border border-zinc-700 rounded px-1.5 py-1 text-xs"
              />
              <button
                type="button"
                onClick={() =>
                  setForm({
                    ...form,
                    inventory: {
                      ...form.inventory,
                      gear: form.inventory.gear.filter((_, idx) => idx !== i),
                    },
                  })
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
              Active Effects & Notes
            </h3>
            <button
              type="button"
              onClick={() =>
                setForm({
                  ...form,
                  activeEffects: [
                    ...(form.activeEffects ?? []),
                    {
                      id: makeId('eff'),
                      name: '',
                      description: '',
                      duration: 'until_ten_minute_recovery',
                      stepModifier: 0,
                    },
                  ],
                })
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
                onChange={(e) => {
                  const activeEffects = [...(form.activeEffects ?? [])];
                  activeEffects[i] = { ...eff, name: e.target.value };
                  setForm({ ...form, activeEffects });
                }}
                placeholder="Effect name"
                className={`${inputCls} flex-1`}
              />
              <input
                type="number"
                value={eff.stepModifier ?? 0}
                onChange={(e) => {
                  const activeEffects = [...(form.activeEffects ?? [])];
                  activeEffects[i] = { ...eff, stepModifier: numVal(e.target.value) };
                  setForm({ ...form, activeEffects });
                }}
                className="w-12 bg-zinc-800 border border-zinc-700 rounded px-1 py-1 text-xs"
                title="Step Modifier (+/-)"
              />
              <select
                value={eff.duration ?? 'special'}
                onChange={(e) => {
                  const activeEffects = [...(form.activeEffects ?? [])];
                  activeEffects[i] = {
                    ...eff,
                    duration: e.target.value as RecoveryLinkedDuration,
                  };
                  setForm({ ...form, activeEffects });
                }}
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
                  setForm({
                    ...form,
                    activeEffects: (form.activeEffects ?? []).filter((_, idx) => idx !== i),
                  })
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
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              className="w-full bg-zinc-800 border border-zinc-700 rounded px-2 py-1 text-xs h-16 resize-y"
              placeholder="Background, connections, session notes..."
            />
          </Field>
        </section>
      </div>

      <div className="flex justify-end pt-1">
        <button
          type="button"
          onClick={() => onSave(form)}
          className="px-6 py-2 rounded-full bg-violet-600 text-white text-xs font-bold hover:bg-violet-500 transition-colors shadow-lg shadow-violet-900/20"
        >
          {isNew ? 'Create Character' : 'Save Character Changes'}
        </button>
      </div>
    </div>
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
