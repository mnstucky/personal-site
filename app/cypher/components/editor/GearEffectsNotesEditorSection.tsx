'use client';

import type { Dispatch, SetStateAction } from 'react';
import type {
  ActiveEffect,
  CypherCharacter,
  GearItem,
  RecoveryLinkedDuration,
} from '../../../types/cypher';
import { RECOVERY_LINKED_LABELS, makeId } from '../../../lib/cypherRules';
import { EDITOR_INPUT_CLS as inputCls } from '../../constants';
import { Field, numVal, removeAt, replaceAt } from './editorUtils';

interface GearEffectsNotesEditorSectionProps {
  form: CypherCharacter;
  setForm: Dispatch<SetStateAction<CypherCharacter>>;
}

export function GearEffectsNotesEditorSection({
  form,
  setForm,
}: GearEffectsNotesEditorSectionProps) {
  const updateGearAt = (index: number, updater: (g: GearItem) => GearItem) => {
    setForm((prev) => ({
      ...prev,
      inventory: {
        ...prev.inventory,
        gear: replaceAt(prev.inventory.gear, index, updater),
      },
    }));
  };

  const updateActiveEffectAt = (
    index: number,
    updater: (eff: ActiveEffect) => ActiveEffect
  ) => {
    setForm((prev) => ({
      ...prev,
      activeEffects: replaceAt(prev.activeEffects ?? [], index, updater),
    }));
  };

  return (
    <>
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
    </>
  );
}
