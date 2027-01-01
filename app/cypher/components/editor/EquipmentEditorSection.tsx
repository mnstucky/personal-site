'use client';

import type { Dispatch, SetStateAction } from 'react';
import type {
  ArmorItem,
  ArmorWeight,
  CypherCharacter,
  ShieldItem,
  WeaponItem,
  WeaponWeight,
} from '../../../types/cypher';
import {
  deriveShieldStatus,
  getShieldMaxWounds,
  getShieldWounds,
  getWeaponActionReminder,
  getWeaponAttackMode,
  getWeaponBaseDamage,
  makeId,
  setWeaponAttackMode,
} from '../../../lib/cypherRules';
import { EDITOR_INPUT_CLS as inputCls } from '../../constants';
import { numVal, removeAt, replaceAt } from './editorUtils';

interface EquipmentEditorSectionProps {
  form: CypherCharacter;
  setForm: Dispatch<SetStateAction<CypherCharacter>>;
}

export function EquipmentEditorSection({
  form,
  setForm,
}: EquipmentEditorSectionProps) {
  const updateWeaponAt = (index: number, updater: (w: WeaponItem) => WeaponItem) => {
    setForm((prev) => ({
      ...prev,
      inventory: {
        ...prev.inventory,
        weapons: replaceAt(prev.inventory.weapons, index, updater),
      },
    }));
  };

  const updateArmorAt = (index: number, updater: (a: ArmorItem) => ArmorItem) => {
    setForm((prev) => ({
      ...prev,
      inventory: {
        ...prev.inventory,
        armor: replaceAt(prev.inventory.armor, index, updater),
      },
    }));
  };

  const updateShieldAt = (index: number, updater: (s: ShieldItem) => ShieldItem) => {
    setForm((prev) => ({
      ...prev,
      inventory: {
        ...prev.inventory,
        shields: replaceAt(prev.inventory.shields, index, updater),
      },
    }));
  };

  return (
    <>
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
    </>
  );
}
