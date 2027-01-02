'use client';

import { useEffect, useMemo, useState } from 'react';
import type { OgCrdReferencePack } from '../../types/cypherCatalog';
import { loadOgCrdReference } from '../../lib/cypherCatalogLoader';
import { useCypherCatalog } from '../hooks/useCypherCatalog';
import { ModalShell } from './ui/ModalShell';

type RefTab =
  | 'tables'
  | 'downtime'
  | 'effects'
  | 'power_shifts'
  | 'intrusions'
  | 'glossary'
  | 'characteristics'
  | 'changes'
  | 'arcs';

type TableGroup = 'all' | 'core' | 'currency' | 'equipment' | 'cyphers' | 'other';

const TAB_LABELS: Array<{ id: RefTab; label: string }> = [
  { id: 'tables', label: 'Tables' },
  { id: 'downtime', label: 'Downtime (RP)' },
  { id: 'effects', label: 'Effects & Mods' },
  { id: 'power_shifts', label: 'Power Shifts' },
  { id: 'intrusions', label: 'Intrusions' },
  { id: 'glossary', label: 'Glossary' },
  { id: 'characteristics', label: 'Core Rules' },
  { id: 'changes', label: '2026 Changes' },
  { id: 'arcs', label: 'Arc Ideas' },
];

function classifyTable(name: string): TableGroup {
  const lower = name.toLowerCase();
  if (lower.includes('currency')) return 'currency';
  if (lower.includes('items')) return 'equipment';
  if (lower.includes('cypher')) return 'cyphers';
  if (
    [
      'skill training',
      'price categories',
      'attacking',
      'defending',
      'weapons',
      'armor',
      'difficulty',
      'special rolls',
      'range',
      'wounds',
      'pool damage to wound conversions',
      'rallying',
      'treatment',
      'recoveries',
    ].includes(lower)
  ) {
    return 'core';
  }
  return 'other';
}

interface ReferenceModalProps {
  onClose: () => void;
  defaultFocusName?: string;
}

export function ReferenceModal({ onClose, defaultFocusName }: ReferenceModalProps) {
  const [tab, setTab] = useState<RefTab>('tables');
  const [search, setSearch] = useState('');
  const [tableGroup, setTableGroup] = useState<TableGroup>('core');
  const [expandedTable, setExpandedTable] = useState<string | null>(null);
  const [selectedFocusSlug, setSelectedFocusSlug] = useState<string>('');
  const [refPack, setRefPack] = useState<OgCrdReferencePack | null>(null);
  const [error, setError] = useState<string | null>(null);

  const { crdPack } = useCypherCatalog(false);

  useEffect(() => {
    let active = true;
    loadOgCrdReference()
      .then((pack) => {
        if (active) setRefPack(pack);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load OG-CRD reference data.');
      });
    return () => {
      active = false;
    };
  }, []);

  const fociWithIntrusions = useMemo(
    () => (crdPack?.foci ?? []).filter((f) => (f.gmIntrusions?.length ?? 0) > 0),
    [crdPack]
  );

  const effectiveFocusSlug = useMemo(() => {
    if (selectedFocusSlug) return selectedFocusSlug;
    if (defaultFocusName) {
      const match = fociWithIntrusions.find(
        (f) => f.name.toLowerCase() === defaultFocusName.toLowerCase()
      );
      if (match) return match.slug;
    }
    return fociWithIntrusions[0]?.slug ?? '';
  }, [selectedFocusSlug, defaultFocusName, fociWithIntrusions]);

  const activeFocus = fociWithIntrusions.find((f) => f.slug === effectiveFocusSlug);
  const q = search.trim().toLowerCase();

  const filteredTables = useMemo(() => {
    if (!refPack) return [];
    return refPack.tables.filter((t) => {
      if (tableGroup !== 'all' && classifyTable(t.name) !== tableGroup) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.cols.some((c) => c.toLowerCase().includes(q)) ||
        t.rows.some((r) => r.some((cell) => cell.toLowerCase().includes(q)))
      );
    });
  }, [refPack, tableGroup, q]);

  const filteredGlossary = useMemo(() => {
    if (!refPack) return [];
    return refPack.glossary.filter(
      (g) => !q || g.term.toLowerCase().includes(q) || g.def.toLowerCase().includes(q)
    );
  }, [refPack, q]);

  const filteredCharacteristics = useMemo(() => {
    if (!refPack?.characteristics) return [];
    return refPack.characteristics.filter(
      (c) =>
        !q ||
        c.term.toLowerCase().includes(q) ||
        c.description.some((d) => d.toLowerCase().includes(q))
    );
  }, [refPack, q]);

  const filteredDifferences = useMemo(() => {
    if (!refPack) return [];
    return refPack.differences.filter(
      (d) => !q || d.name.toLowerCase().includes(q) || d.description.toLowerCase().includes(q)
    );
  }, [refPack, q]);

  const filteredPowerShifts = useMemo(() => {
    if (!refPack) return [];
    return refPack.powerShifts.filter(
      (p) => !q || p.name.toLowerCase().includes(q) || p.description.toLowerCase().includes(q)
    );
  }, [refPack, q]);

  const filteredArcIdeas = useMemo(() => {
    if (!refPack) return [];
    return refPack.arcIdeas.filter(
      (a) => !q || a.name.toLowerCase().includes(q) || a.description.toLowerCase().includes(q)
    );
  }, [refPack, q]);

  const filteredResources = useMemo(() => {
    if (!refPack?.resourceActivities) return [];
    return refPack.resourceActivities.filter(
      (r) => !q || r.name.toLowerCase().includes(q) || r.description.toLowerCase().includes(q)
    );
  }, [refPack, q]);

  return (
    <ModalShell onClose={onClose} ariaLabel="OG-CRD 2026 Quick Reference">
      <div className="w-full max-w-4xl max-h-[88vh] flex flex-col bg-zinc-900 border border-zinc-700 rounded-xl shadow-2xl overflow-hidden text-zinc-100">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 bg-zinc-800/90 border-b border-zinc-700 gap-3">
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-zinc-100">OG-CRD (2026) Quick Reference</h2>
            <p className="text-[10px] text-zinc-400">
              {refPack
                ? `v${refPack.version} (${refPack.updated}) · Cypher Open License`
                : 'Loading reference bundle…'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-2.5 py-1 rounded border border-zinc-600 bg-zinc-900 hover:bg-zinc-800 text-xs text-zinc-200"
          >
            Close
          </button>
        </div>

        {/* Tabs + Search */}
        <div className="px-4 py-2 bg-zinc-950/70 border-b border-zinc-800 space-y-2">
          <div className="flex flex-wrap gap-1">
            {TAB_LABELS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`px-2 py-1 rounded text-[11px] font-bold border transition-colors ${
                  tab === t.id
                    ? 'bg-violet-600 border-violet-500 text-white'
                    : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200 hover:border-zinc-600'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter current tab…"
            className="w-full bg-zinc-900 border border-zinc-700 focus:border-violet-500 rounded px-2.5 py-1 text-xs text-zinc-100 focus:outline-none"
          />
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 text-xs space-y-3">
          {error && (
            <div className="p-2.5 rounded bg-red-950/50 border border-red-900 text-red-300">
              {error}
            </div>
          )}
          {!refPack && !error && <p className="text-zinc-500 italic">Loading OG-CRD reference…</p>}

          {refPack && tab === 'tables' && (
            <div className="space-y-3">
              <div className="flex flex-wrap gap-1">
                {(['core', 'currency', 'equipment', 'cyphers', 'other', 'all'] as TableGroup[]).map(
                  (grp) => (
                    <button
                      key={grp}
                      type="button"
                      onClick={() => setTableGroup(grp)}
                      className={`px-2 py-0.5 rounded text-[10px] capitalize border ${
                        tableGroup === grp
                          ? 'bg-sky-900/60 border-sky-500 text-sky-200 font-bold'
                          : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:border-zinc-600'
                      }`}
                    >
                      {grp}
                    </button>
                  )
                )}
              </div>
              {filteredTables.length === 0 ? (
                <p className="text-zinc-500 italic">No tables match.</p>
              ) : (
                filteredTables.map((t) => {
                  const isOpen = expandedTable === t.name || filteredTables.length === 1 || !!q;
                  return (
                    <div
                      key={t.name}
                      className="rounded-lg border border-zinc-800 bg-zinc-950/60 overflow-hidden"
                    >
                      <button
                        type="button"
                        onClick={() => setExpandedTable(isOpen && !q ? null : t.name)}
                        className="w-full px-3 py-2 flex items-center justify-between text-left hover:bg-zinc-900/60"
                      >
                        <span className="font-bold text-zinc-100">{t.name}</span>
                        <span className="text-[10px] text-zinc-500">
                          {t.rows.length} rows {t.ref.length > 0 ? `· ${t.ref.join(', ')}` : ''}
                        </span>
                      </button>
                      {isOpen && (
                        <div className="overflow-x-auto border-t border-zinc-800">
                          <table className="w-full text-[11px] border-collapse">
                            {t.cols.length > 0 && (
                              <thead>
                                <tr className="bg-zinc-900/80 text-zinc-400">
                                  {t.cols.map((col, idx) => (
                                    <th
                                      key={idx}
                                      className="px-2.5 py-1.5 text-left font-bold border-b border-zinc-800"
                                    >
                                      {col}
                                    </th>
                                  ))}
                                </tr>
                              </thead>
                            )}
                            <tbody>
                              {t.rows.map((row, rIdx) => (
                                <tr key={rIdx} className="border-b border-zinc-900/80 last:border-0">
                                  {row.map((cell, cIdx) => (
                                    <td key={cIdx} className="px-2.5 py-1.5 text-zinc-300 align-top">
                                      {cell}
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}

          {refPack && tab === 'downtime' && (
            <div className="space-y-2">
              <p className="text-[11px] text-zinc-400">
                OG-CRD Resource Point activities. Spend RP earned on character advancements (1 RP at Tiers 1–2, 2 RP at Tiers 3–4, 3 RP at Tiers 5–6).
              </p>
              {filteredResources.map((r) => (
                <div
                  key={r.name}
                  className="p-2.5 rounded-lg border border-zinc-800 bg-zinc-950/60 space-y-1"
                >
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-zinc-100">{r.name}</span>
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-950/50 border border-emerald-800 text-emerald-300 font-bold">
                      {r.cost === 0 ? '0 RP' : `${r.cost}${r.plus ? '+' : ''} RP`}
                    </span>
                  </div>
                  <p className="text-[11px] text-zinc-300">{r.description}</p>
                  {r.sidebar && r.sidebar.length > 0 && (
                    <p className="text-[10px] text-zinc-500 italic">{r.sidebar.join(' ')}</p>
                  )}
                </div>
              ))}
            </div>
          )}

          {refPack && tab === 'effects' && (
            <div className="space-y-4">
              {refPack.minorEffects && refPack.minorEffects.length > 0 && (
                <section className="space-y-1.5">
                  <h3 className="text-[10px] uppercase tracking-widest text-sky-300 font-bold">
                    Minor Effects (Natural 19)
                  </h3>
                  {refPack.minorEffects.map((e) => (
                    <div key={e.name} className="p-2 rounded border border-zinc-800 bg-zinc-950/60">
                      <span className="font-bold text-zinc-100">{e.name}: </span>
                      <span className="text-zinc-300">{e.description}</span>
                    </div>
                  ))}
                </section>
              )}
              {refPack.majorEffects && refPack.majorEffects.length > 0 && (
                <section className="space-y-1.5">
                  <h3 className="text-[10px] uppercase tracking-widest text-amber-300 font-bold">
                    Major Effects (Natural 20)
                  </h3>
                  {refPack.majorEffects.map((e) => (
                    <div key={e.name} className="p-2 rounded border border-zinc-800 bg-zinc-950/60">
                      <span className="font-bold text-zinc-100">{e.name}: </span>
                      <span className="text-zinc-300">{e.description}</span>
                    </div>
                  ))}
                </section>
              )}
              {refPack.specialDamage && refPack.specialDamage.length > 0 && (
                <section className="space-y-1.5">
                  <h3 className="text-[10px] uppercase tracking-widest text-rose-300 font-bold">
                    Special Damage &amp; Conditions
                  </h3>
                  {refPack.specialDamage.map((e) => (
                    <div key={e.name} className="p-2 rounded border border-zinc-800 bg-zinc-950/60">
                      <span className="font-bold text-zinc-100">{e.name}: </span>
                      <span className="text-zinc-300">{e.description}</span>
                    </div>
                  ))}
                </section>
              )}
              {refPack.modifications && refPack.modifications.length > 0 && (
                <section className="space-y-1.5">
                  <h3 className="text-[10px] uppercase tracking-widest text-violet-300 font-bold">
                    Situational Task &amp; Combat Modifications
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    {refPack.modifications.map((m) => (
                      <div key={m.name} className="p-2.5 rounded border border-zinc-800 bg-zinc-950/60 space-y-1">
                        <div className="font-bold text-zinc-100">{m.name}</div>
                        <ul className="list-disc list-inside text-[11px] text-zinc-300 space-y-0.5">
                          {m.items.map((item, idx) => (
                            <li key={idx}>{item}</li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </div>
          )}

          {refPack && tab === 'power_shifts' && (
            <div className="space-y-2">
              <p className="text-[11px] text-zinc-400">
                OG-CRD Power Shifts (Superheroes &amp; high-power campaigns).
              </p>
              {filteredPowerShifts.map((ps) => (
                <div key={ps.name} className="p-2.5 rounded border border-zinc-800 bg-zinc-950/60">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-amber-200">{ps.name}</span>
                    {ps.effortAllowed === false && (
                      <span className="text-[9px] px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-400">
                        No Effort
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-zinc-300 mt-0.5">{ps.description}</p>
                </div>
              ))}
            </div>
          )}

          {refPack && tab === 'intrusions' && (
            <div className="space-y-4">
              <section className="space-y-1.5">
                <h3 className="text-[10px] uppercase tracking-widest text-rose-300 font-bold">
                  General GM Intrusions ({refPack.gmIntrusions.length})
                </h3>
                <ul className="space-y-1">
                  {refPack.gmIntrusions.map((gi, idx) => (
                    <li
                      key={idx}
                      className="p-2 rounded border border-zinc-800 bg-zinc-950/60 text-[11px] text-zinc-300"
                    >
                      {gi}
                    </li>
                  ))}
                </ul>
              </section>

              {fociWithIntrusions.length > 0 && (
                <section className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-[10px] uppercase tracking-widest text-violet-300 font-bold">
                      Focus-Specific GM Intrusions ({fociWithIntrusions.length} Foci)
                    </h3>
                    <select
                      value={effectiveFocusSlug}
                      onChange={(e) => setSelectedFocusSlug(e.target.value)}
                      className="bg-zinc-950 border border-zinc-700 rounded px-2 py-0.5 text-[11px] text-zinc-100"
                    >
                      {fociWithIntrusions.map((f) => (
                        <option key={f.slug} value={f.slug}>
                          {f.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  {activeFocus?.gmIntrusions?.map((gi, idx) => (
                    <div
                      key={idx}
                      className="p-2 rounded border border-zinc-800 bg-zinc-950/60 text-[11px] text-zinc-300"
                    >
                      {gi}
                    </div>
                  ))}
                </section>
              )}

              <section className="space-y-1.5">
                <h3 className="text-[10px] uppercase tracking-widest text-amber-300 font-bold">
                  Player Intrusions (1 XP, no action)
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-1.5">
                  {refPack.playerIntrusions.map((pi) => (
                    <div
                      key={pi.name}
                      className="p-2 rounded border border-zinc-800 bg-zinc-950/60"
                    >
                      <div className="font-bold text-amber-200">{pi.name}</div>
                      <p className="text-[11px] text-zinc-300 mt-0.5">{pi.description}</p>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          )}

          {refPack && tab === 'glossary' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-1.5">
              {filteredGlossary.map((g, idx) => (
                <div
                  key={`${g.term}-${idx}`}
                  className="p-2 rounded border border-zinc-800 bg-zinc-950/60 flex justify-between gap-2"
                >
                  <span className="font-bold text-zinc-100">{g.term}</span>
                  <span className="text-[10px] text-zinc-500">→ {g.def}</span>
                </div>
              ))}
            </div>
          )}

          {refPack && tab === 'characteristics' && (
            <div className="space-y-2">
              {filteredCharacteristics.map((c) => (
                <div
                  key={c.term}
                  className="p-2.5 rounded border border-zinc-800 bg-zinc-950/60 space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-zinc-100">{c.term}</span>
                    {c.ref.length > 0 && (
                      <span className="text-[10px] text-zinc-500">{c.ref.join(', ')}</span>
                    )}
                  </div>
                  {c.description.map((p, idx) => (
                    <p key={idx} className="text-[11px] text-zinc-300">
                      {p}
                    </p>
                  ))}
                  {c.sidebar && c.sidebar.length > 0 && (
                    <p className="text-[10px] text-zinc-500 italic">{c.sidebar.join(' ')}</p>
                  )}
                </div>
              ))}
            </div>
          )}

          {refPack && tab === 'changes' && (
            <div className="space-y-2">
              <p className="text-[11px] text-zinc-400">
                Key differences between Cypher System (2015–2025) and OG-CRD (2026).
              </p>
              {filteredDifferences.map((d) => (
                <div key={d.name} className="p-2.5 rounded border border-zinc-800 bg-zinc-950/60">
                  <div className="font-bold text-emerald-300">{d.name}</div>
                  <p className="text-[11px] text-zinc-300 mt-0.5">{d.description}</p>
                </div>
              ))}
            </div>
          )}

          {refPack && tab === 'arcs' && (
            <div className="space-y-2">
              <p className="text-[11px] text-zinc-400">
                OG-CRD Character Arc ideas. Progress a step for 1 XP; climax awards 4 XP (success) or 2 XP (fail).
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-1.5">
                {filteredArcIdeas.map((a) => (
                  <div key={a.name} className="p-2.5 rounded border border-zinc-800 bg-zinc-950/60">
                    <div className="font-bold text-violet-200">{a.name}</div>
                    <p className="text-[11px] text-zinc-300 mt-0.5">{a.description}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </ModalShell>
  );
}
