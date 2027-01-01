'use client';

import type { Dispatch, SetStateAction } from 'react';
import type {
  ArtifactItem,
  CypherCharacter,
  CypherItem,
  CypherKind,
  CypherPowerTier,
} from '../../../types/cypher';
import { makeId } from '../../../lib/cypherRules';
import { EDITOR_INPUT_CLS as inputCls } from '../../constants';
import type { CatalogPickerKind } from '../CatalogPickerModal';
import { numVal, removeAt, replaceAt } from './editorUtils';

interface CyphersArtifactsEditorSectionProps {
  form: CypherCharacter;
  setForm: Dispatch<SetStateAction<CypherCharacter>>;
  setPickerKind: (kind: CatalogPickerKind | null) => void;
}

export function CyphersArtifactsEditorSection({
  form,
  setForm,
  setPickerKind,
}: CyphersArtifactsEditorSectionProps) {
  const updateCypherAt = (index: number, updater: (c: CypherItem) => CypherItem) => {
    setForm((prev) => ({
      ...prev,
      cyphers: replaceAt(prev.cyphers, index, updater),
    }));
  };

  const updateArtifactAt = (index: number, updater: (a: ArtifactItem) => ArtifactItem) => {
    setForm((prev) => ({
      ...prev,
      artifacts: replaceAt(prev.artifacts, index, updater),
    }));
  };

  return (
    <>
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
    </>
  );
}
