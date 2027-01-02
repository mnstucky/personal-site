'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { CypherCharacter, NpcTarget } from '../../types/cypher';
import { isCharacterDead, isNpcDefeated } from '../../lib/cypherRules';
import {
  getRealtimeStatusSnapshot,
  getServerRealtimeStatusSnapshot,
  subscribeRealtimeStatus,
} from '../../lib/firebaseClient';

interface CypherTopBarProps {
  activeCharacters: CypherCharacter[];
  hiddenCharacters: CypherCharacter[];
  activeNpcs: NpcTarget[];
  hiddenNpcs: NpcTarget[];
  isLoadingCharacters: boolean;
  expandedId: string | null;
  expandedNpcId: string | null;
  hasExpandedChar: boolean;
  pendingCountByPc: Map<string, number>;
  pendingTasksCount: number;
  showHidden: boolean;
  mobileView: 'sheet' | 'log';
  gameLogCount: number;
  onToggleMobileView: () => void;
  onSelectCharacter: (id: string) => void;
  onToggleActive: (id: string) => void;
  onSelectNpc: (id: string) => void;
  onToggleNpcActive: (id: string) => void;
  onToggleShowHidden: () => void;
  onCreateNew: () => void;
  onOpenNpcModal: () => void;
  onOpenGmModal: () => void;
  onOpenCustomRoller: () => void;
  onOpenReference: () => void;
}

export function CypherTopBar({
  activeCharacters,
  hiddenCharacters,
  activeNpcs,
  hiddenNpcs,
  isLoadingCharacters,
  expandedId,
  expandedNpcId,
  hasExpandedChar,
  pendingCountByPc,
  pendingTasksCount,
  showHidden,
  mobileView,
  gameLogCount,
  onToggleMobileView,
  onSelectCharacter,
  onToggleActive,
  onSelectNpc,
  onToggleNpcActive,
  onToggleShowHidden,
  onCreateNew,
  onOpenNpcModal,
  onOpenGmModal,
  onOpenCustomRoller,
  onOpenReference,
}: CypherTopBarProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const realtimeStatus = useSyncExternalStore(
    subscribeRealtimeStatus,
    getRealtimeStatusSnapshot,
    getServerRealtimeStatusSnapshot
  );

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileMenuOpen]);

  const closeMobileMenu = () => setMobileMenuOpen(false);

  const selectedLabel = expandedId
    ? activeCharacters.find((c) => c.id === expandedId)?.name ?? null
    : expandedNpcId
      ? activeNpcs.find((n) => n.id === expandedNpcId)?.name ?? null
      : null;

  const totalHidden = hiddenCharacters.length + hiddenNpcs.length;

  return (
    <header className="sticky top-0 z-30 h-11 bg-zinc-950/95 backdrop-blur border-b border-zinc-800 px-2 flex items-center gap-2">
      {/* Mobile Header: Hamburger Menu + Title + Game Log / Sheet Toggle */}
      <div className="flex lg:hidden items-center justify-between gap-2 w-full">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            className="relative flex-shrink-0 inline-flex items-center justify-center w-8 h-8 rounded-md border border-zinc-800 bg-zinc-900 text-zinc-200 hover:border-zinc-700 hover:text-white transition-colors"
            aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={mobileMenuOpen}
            aria-controls="mobile-cypher-menu"
          >
            {mobileMenuOpen ? (
              <svg
                className="w-4 h-4"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            ) : (
              <svg
                className="w-4 h-4"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <line x1="3" y1="6" x2="21" y2="6" />
                <line x1="3" y1="12" x2="21" y2="12" />
                <line x1="3" y1="18" x2="21" y2="18" />
              </svg>
            )}
            {!mobileMenuOpen && pendingTasksCount > 0 && (
              <span
                className="absolute -top-1 -right-1 h-2.5 w-2.5 rounded-full bg-amber-500 ring-2 ring-zinc-950"
                aria-hidden="true"
              />
            )}
          </button>

          <div className="min-w-0 flex items-center gap-1.5">
            {realtimeStatus !== 'disabled' && (
              <span
                className={`h-1.5 w-1.5 rounded-full flex-shrink-0 ${
                  realtimeStatus === 'live'
                    ? 'bg-emerald-400'
                    : realtimeStatus === 'connecting'
                      ? 'bg-amber-400 animate-pulse'
                      : 'bg-zinc-600'
                }`}
                title={
                  realtimeStatus === 'live'
                    ? 'Realtime sync connected'
                    : realtimeStatus === 'connecting'
                      ? 'Connecting realtime sync…'
                      : 'Realtime sync unavailable — polling for updates over HTTP'
                }
                aria-hidden="true"
              />
            )}
            <span className="text-xs font-semibold text-zinc-200 truncate">
              {mobileView === 'log' ? 'Game Log' : (selectedLabel ?? 'Cypher')}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            closeMobileMenu();
            onToggleMobileView();
          }}
          className={`flex-shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border text-[11px] font-bold transition-colors whitespace-nowrap ${
            mobileView === 'log'
              ? 'bg-violet-600/90 border-violet-500 text-white hover:bg-violet-500'
              : 'bg-zinc-900 border-zinc-700 text-zinc-200 hover:bg-zinc-800 hover:text-white'
          }`}
          aria-label={
            mobileView === 'log' ? 'Switch to character sheet' : 'Switch to game log'
          }
          aria-pressed={mobileView === 'log'}
        >
          <span>
            {mobileView === 'log'
              ? 'Sheet'
              : `Log${gameLogCount > 0 ? ` (${gameLogCount})` : ''}`}
          </span>
          {mobileView === 'sheet' && pendingTasksCount > 0 && (
            <span className="px-1.5 py-0 rounded-full bg-amber-500 text-zinc-950 text-[9px] font-extrabold leading-4">
              {pendingTasksCount}
            </span>
          )}
        </button>
      </div>

      {/* Desktop Header */}
      <div className="hidden lg:flex items-center gap-2 w-full">
      {/* Character & NPC Quick Switcher */}
      <div className="flex-1 min-w-0 flex items-center gap-1 overflow-x-auto scrollbar-hide">
        {isLoadingCharacters && activeCharacters.length === 0 ? (
          <span className="flex items-center gap-1.5 text-[11px] text-zinc-400 px-1 whitespace-nowrap">
            <span
              className="h-3 w-3 rounded-full border-2 border-zinc-600 border-t-violet-400 animate-spin"
              aria-hidden="true"
            />
            Loading characters...
          </span>
        ) : activeCharacters.length === 0 && activeNpcs.length === 0 ? (
          <span className="text-[11px] text-zinc-600 px-1 whitespace-nowrap">
            No active characters
          </span>
        ) : (
          activeCharacters.map((char) => {
            const dead = isCharacterDead(char.wounds);
            const isSelected = expandedId === char.id;
            const charPending = pendingCountByPc.get(char.id) ?? 0;
            return (
              <div
                key={char.id}
                onClick={() => onSelectCharacter(char.id)}
                className={`flex-shrink-0 flex items-center gap-1.5 px-2.5 py-1 rounded-md border cursor-pointer transition-colors text-xs ${
                  isSelected
                    ? 'bg-zinc-800 border-violet-500 text-zinc-100 shadow-[0_0_12px_rgba(139,92,246,0.2)]'
                    : charPending > 0
                      ? 'bg-amber-950/35 border-amber-500/80 text-amber-100 hover:border-amber-400'
                      : dead
                        ? 'bg-red-950/30 border-red-900 text-red-200 hover:border-red-700'
                        : 'bg-zinc-900 border-zinc-800 text-zinc-300 hover:border-zinc-700 hover:text-zinc-100'
                }`}
              >
                <span className="font-medium truncate max-w-[140px]">
                  {char.name}
                </span>
                {charPending > 0 && (
                  <span
                    className="px-1.5 py-0 rounded-full bg-amber-500 text-zinc-950 text-[9px] font-extrabold leading-4 animate-pulse"
                    title={`${charPending} pending GM task${charPending > 1 ? 's' : ''}`}
                  >
                    {charPending}
                  </span>
                )}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleActive(char.id);
                  }}
                  className="text-zinc-600 hover:text-red-400 transition-colors leading-none"
                  title="Hide character"
                  aria-label={`Hide ${char.name}`}
                >
                  ×
                </button>
              </div>
            );
          })
        )}

        {/* NPC / Object Target Pills */}
        {activeNpcs.length > 0 && (
          <>
            <div className="h-5 w-px bg-zinc-800 mx-1 shrink-0" aria-hidden="true" />
            {activeNpcs.map((npc) => {
              const defeated = isNpcDefeated(npc);
              const isSelected = expandedNpcId === npc.id;
              const isObject = npc.kind === 'object';
              const healthRatio =
                npc.maxHealth > 0 ? npc.currentHealth / npc.maxHealth : 1;
              const chipClasses = isSelected
                ? isObject
                  ? 'bg-amber-950/60 border-amber-400 text-amber-100 shadow-[0_0_12px_rgba(245,158,11,0.2)]'
                  : healthRatio < 0.15
                    ? 'bg-red-950/60 border-red-400 text-red-100 shadow-[0_0_12px_rgba(239,68,68,0.2)]'
                    : healthRatio < 0.5
                      ? 'bg-yellow-950/60 border-yellow-400 text-yellow-100 shadow-[0_0_12px_rgba(234,179,8,0.2)]'
                      : 'bg-emerald-950/60 border-emerald-400 text-emerald-100 shadow-[0_0_12px_rgba(16,185,129,0.2)]'
                : defeated
                  ? 'bg-zinc-950/60 border-zinc-800 text-zinc-500 line-through'
                  : isObject
                    ? 'bg-amber-950/20 border-amber-900/60 text-amber-200 hover:border-amber-700'
                    : healthRatio < 0.15
                      ? 'bg-red-950/25 border-red-900/70 text-red-200 hover:border-red-700'
                      : healthRatio < 0.5
                        ? 'bg-yellow-950/25 border-yellow-900/70 text-yellow-200 hover:border-yellow-700'
                        : 'bg-emerald-950/20 border-emerald-900/60 text-emerald-200 hover:border-emerald-700';
              return (
                <div
                  key={npc.id}
                  onClick={() => onSelectNpc(npc.id)}
                  className={`flex-shrink-0 flex items-center gap-1.5 px-2.5 py-1 rounded-md border cursor-pointer transition-colors text-xs ${chipClasses}`}
                >
                  <span className="font-medium truncate max-w-[120px]">{npc.name}</span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleNpcActive(npc.id);
                    }}
                    className="text-zinc-600 hover:text-red-400 transition-colors leading-none"
                    title={`Hide ${npc.name}`}
                    aria-label={`Hide ${npc.name}`}
                  >
                    ×
                  </button>
                </div>
              );
            })}
          </>
        )}
      </div>

      {/* Action Buttons */}
      <div className="flex-shrink-0 flex items-center gap-1.5 relative">
        {realtimeStatus !== 'disabled' && (
          <span
            className={`hidden sm:inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[10px] whitespace-nowrap ${
              realtimeStatus === 'live'
                ? 'border-emerald-900/70 bg-emerald-950/30 text-emerald-300'
                : realtimeStatus === 'connecting'
                  ? 'border-amber-900/70 bg-amber-950/30 text-amber-300'
                  : 'border-zinc-800 bg-zinc-900/60 text-zinc-500'
            }`}
            title={
              realtimeStatus === 'live'
                ? 'Realtime sync connected'
                : realtimeStatus === 'connecting'
                  ? 'Connecting realtime sync…'
                  : 'Realtime sync unavailable — polling for updates over HTTP'
            }
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                realtimeStatus === 'live'
                  ? 'bg-emerald-400'
                  : realtimeStatus === 'connecting'
                    ? 'bg-amber-400 animate-pulse'
                    : 'bg-zinc-600'
              }`}
              aria-hidden="true"
            />
            {realtimeStatus === 'live'
              ? 'Live'
              : realtimeStatus === 'connecting'
                ? 'Syncing'
                : 'Offline'}
          </span>
        )}
        <button
          type="button"
          onClick={onToggleShowHidden}
          className={`px-2.5 py-1 rounded-md border text-[11px] transition-colors whitespace-nowrap ${
            showHidden
              ? 'bg-zinc-800 border-zinc-600 text-zinc-100'
              : 'border-zinc-800 text-zinc-400 hover:text-zinc-200 hover:border-zinc-700'
          }`}
        >
          {showHidden
            ? 'Close Hidden'
            : `Hidden (${hiddenCharacters.length + hiddenNpcs.length})`}
        </button>
        <button
          type="button"
          onClick={onCreateNew}
          className="px-2.5 py-1 rounded-md bg-emerald-700/80 hover:bg-emerald-600 text-white text-[11px] font-bold transition-colors whitespace-nowrap"
        >
          + PC
        </button>
        <button
          type="button"
          onClick={onOpenNpcModal}
          className="px-2.5 py-1 rounded-md bg-rose-700/80 hover:bg-rose-600 text-white text-[11px] font-bold transition-colors whitespace-nowrap"
          title="GM: Add a basic NPC or Object target"
        >
          + NPC
        </button>
        <button
          type="button"
          onClick={onOpenReference}
          className="px-2 py-1 rounded-md border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 text-zinc-200 text-[11px] font-bold transition-colors whitespace-nowrap"
          title="Open OG-CRD (2026) Quick Reference"
        >
          Ref
        </button>
        <button
          type="button"
          onClick={onOpenGmModal}
          className="px-2.5 py-1 rounded-md bg-amber-600/90 hover:bg-amber-500 text-white text-[11px] font-bold transition-colors whitespace-nowrap flex items-center gap-1"
          title="GM: Request a roll or trigger an intrusion"
        >
          <span>GM Task</span>
          {pendingTasksCount > 0 && (
            <span className="px-1 rounded-full bg-zinc-950/70 text-amber-200 text-[9px] font-extrabold">
              {pendingTasksCount}
            </span>
          )}
        </button>
        {hasExpandedChar && (
          <button
            type="button"
            onClick={onOpenCustomRoller}
            className="px-2.5 py-1 rounded-md bg-violet-600/90 hover:bg-violet-500 text-white text-[11px] font-bold transition-colors whitespace-nowrap"
          >
            Roll
          </button>
        )}

        {/* Hidden Characters & NPCs Drawer */}
        {showHidden && (
          <div className="absolute top-full right-0 mt-1.5 z-40 w-64 bg-zinc-900 border border-zinc-800 rounded-xl shadow-2xl p-3 overflow-y-auto max-h-[70vh] space-y-3">
            <div>
              <h2 className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest mb-2">
                Hidden Characters
              </h2>
              {hiddenCharacters.length === 0 && (
                <p className="text-xs text-zinc-600">No hidden characters.</p>
              )}
              <div className="space-y-1">
                {hiddenCharacters.map((c) => (
                  <div
                    key={c.id}
                    className="flex justify-between items-center p-1.5 rounded hover:bg-zinc-800 group"
                  >
                    <span className="text-xs truncate">{c.name}</span>
                    <button
                      type="button"
                      onClick={() => onToggleActive(c.id)}
                      className="text-xs text-violet-400 opacity-0 group-hover:opacity-100 transition-opacity"
                    >
                      Activate
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {hiddenNpcs.length > 0 && (
              <div className="pt-2 border-t border-zinc-800">
                <h2 className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest mb-2">
                  Hidden NPCs
                </h2>
                <div className="space-y-1">
                  {hiddenNpcs.map((npc) => (
                    <div
                      key={npc.id}
                      className="flex justify-between items-center p-1.5 rounded hover:bg-zinc-800 group"
                    >
                      <span className="text-xs truncate">{npc.name}</span>
                      <button
                        type="button"
                        onClick={() => onToggleNpcActive(npc.id)}
                        className="text-xs text-rose-400 opacity-0 group-hover:opacity-100 transition-opacity"
                      >
                        Activate
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
      </div>

      {/* Mobile Hamburger Menu Drawer */}
      {mobileMenuOpen && (
        <>
          <div
            className="fixed inset-0 top-11 z-30 bg-black/50 lg:hidden"
            onClick={closeMobileMenu}
            aria-hidden="true"
          />
          <nav
            id="mobile-cypher-menu"
            aria-label="Cypher menu"
            className="lg:hidden fixed left-0 right-0 top-11 z-40 max-h-[calc(100vh-2.75rem)] overflow-y-auto bg-zinc-950 border-b border-zinc-800 shadow-2xl p-3 space-y-4"
          >
            {/* Quick Actions */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  closeMobileMenu();
                  onCreateNew();
                }}
                className="px-3 py-2 rounded-md bg-emerald-700/80 hover:bg-emerald-600 text-white text-xs font-bold transition-colors"
              >
                + PC
              </button>
              <button
                type="button"
                onClick={() => {
                  closeMobileMenu();
                  onOpenNpcModal();
                }}
                className="px-3 py-2 rounded-md bg-rose-700/80 hover:bg-rose-600 text-white text-xs font-bold transition-colors"
              >
                + NPC
              </button>
              <button
                type="button"
                onClick={() => {
                  closeMobileMenu();
                  onOpenGmModal();
                }}
                className={`px-3 py-2 rounded-md bg-amber-600/90 hover:bg-amber-500 text-white text-xs font-bold transition-colors flex items-center justify-center gap-1.5 ${
                  hasExpandedChar ? '' : 'col-span-2'
                }`}
              >
                <span>GM Task</span>
                {pendingTasksCount > 0 && (
                  <span className="px-1.5 rounded-full bg-zinc-950/70 text-amber-200 text-[10px] font-extrabold">
                    {pendingTasksCount}
                  </span>
                )}
              </button>
              {hasExpandedChar && (
                <button
                  type="button"
                  onClick={() => {
                    closeMobileMenu();
                    onOpenCustomRoller();
                  }}
                  className="px-3 py-2 rounded-md bg-violet-600/90 hover:bg-violet-500 text-white text-xs font-bold transition-colors"
                >
                  Roll
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  closeMobileMenu();
                  onOpenReference();
                }}
                className="col-span-2 px-3 py-1.5 rounded-md border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 text-zinc-200 text-xs font-bold transition-colors"
              >
                OG-CRD Quick Reference
              </button>
            </div>

            {/* Active Characters */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest">
                  Characters
                </h2>
                {realtimeStatus !== 'disabled' && (
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] whitespace-nowrap ${
                      realtimeStatus === 'live'
                        ? 'border-emerald-900/70 bg-emerald-950/30 text-emerald-300'
                        : realtimeStatus === 'connecting'
                          ? 'border-amber-900/70 bg-amber-950/30 text-amber-300'
                          : 'border-zinc-800 bg-zinc-900/60 text-zinc-500'
                    }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        realtimeStatus === 'live'
                          ? 'bg-emerald-400'
                          : realtimeStatus === 'connecting'
                            ? 'bg-amber-400 animate-pulse'
                            : 'bg-zinc-600'
                      }`}
                      aria-hidden="true"
                    />
                    {realtimeStatus === 'live'
                      ? 'Live'
                      : realtimeStatus === 'connecting'
                        ? 'Syncing'
                        : 'Offline'}
                  </span>
                )}
              </div>

              {isLoadingCharacters && activeCharacters.length === 0 ? (
                <div className="flex items-center gap-2 text-xs text-zinc-400 py-1">
                  <span
                    className="h-3 w-3 rounded-full border-2 border-zinc-600 border-t-violet-400 animate-spin"
                    aria-hidden="true"
                  />
                  Loading characters...
                </div>
              ) : activeCharacters.length === 0 ? (
                <p className="text-xs text-zinc-600 py-1">No active characters.</p>
              ) : (
                <div className="space-y-1">
                  {activeCharacters.map((char) => {
                    const dead = isCharacterDead(char.wounds);
                    const isSelected = expandedId === char.id;
                    const charPending = pendingCountByPc.get(char.id) ?? 0;
                    return (
                      <div
                        key={char.id}
                        onClick={() => {
                          onSelectCharacter(char.id);
                          closeMobileMenu();
                        }}
                        className={`flex items-center justify-between gap-2 px-3 py-2 rounded-md border cursor-pointer transition-colors text-xs ${
                          isSelected
                            ? 'bg-zinc-800 border-violet-500 text-zinc-100'
                            : charPending > 0
                              ? 'bg-amber-950/35 border-amber-500/80 text-amber-100'
                              : dead
                                ? 'bg-red-950/30 border-red-900 text-red-200'
                                : 'bg-zinc-900 border-zinc-800 text-zinc-300'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-medium truncate">{char.name}</span>
                          {charPending > 0 && (
                            <span
                              className="px-1.5 py-0 rounded-full bg-amber-500 text-zinc-950 text-[9px] font-extrabold leading-4 animate-pulse shrink-0"
                              title={`${charPending} pending GM task${charPending > 1 ? 's' : ''}`}
                            >
                              {charPending}
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleActive(char.id);
                          }}
                          className="text-zinc-500 hover:text-red-400 transition-colors px-1.5 py-0.5 text-sm leading-none"
                          title="Hide character"
                          aria-label={`Hide ${char.name}`}
                        >
                          ×
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Active NPCs / Targets */}
            {activeNpcs.length > 0 && (
              <div className="space-y-1.5 pt-2 border-t border-zinc-800">
                <h2 className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest">
                  Targets
                </h2>
                <div className="space-y-1">
                  {activeNpcs.map((npc) => {
                    const defeated = isNpcDefeated(npc);
                    const isSelected = expandedNpcId === npc.id;
                    const isObject = npc.kind === 'object';
                    const healthRatio =
                      npc.maxHealth > 0 ? npc.currentHealth / npc.maxHealth : 1;
                    const chipClasses = isSelected
                      ? isObject
                        ? 'bg-amber-950/60 border-amber-400 text-amber-100'
                        : healthRatio < 0.15
                          ? 'bg-red-950/60 border-red-400 text-red-100'
                          : healthRatio < 0.5
                            ? 'bg-yellow-950/60 border-yellow-400 text-yellow-100'
                            : 'bg-emerald-950/60 border-emerald-400 text-emerald-100'
                      : defeated
                        ? 'bg-zinc-950/60 border-zinc-800 text-zinc-500 line-through'
                        : isObject
                          ? 'bg-amber-950/20 border-amber-900/60 text-amber-200'
                          : healthRatio < 0.15
                            ? 'bg-red-950/25 border-red-900/70 text-red-200'
                            : healthRatio < 0.5
                              ? 'bg-yellow-950/25 border-yellow-900/70 text-yellow-200'
                              : 'bg-emerald-950/20 border-emerald-900/60 text-emerald-200';
                    return (
                      <div
                        key={npc.id}
                        onClick={() => {
                          onSelectNpc(npc.id);
                          closeMobileMenu();
                        }}
                        className={`flex items-center justify-between gap-2 px-3 py-2 rounded-md border cursor-pointer transition-colors text-xs ${chipClasses}`}
                      >
                        <span className="font-medium truncate">{npc.name}</span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleNpcActive(npc.id);
                          }}
                          className="text-zinc-500 hover:text-red-400 transition-colors px-1.5 py-0.5 text-sm leading-none"
                          title={`Hide ${npc.name}`}
                          aria-label={`Hide ${npc.name}`}
                        >
                          ×
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Hidden Characters & NPCs */}
            <div className="pt-2 border-t border-zinc-800 space-y-2">
              <button
                type="button"
                onClick={onToggleShowHidden}
                className={`w-full px-3 py-2 rounded-md border text-xs font-medium transition-colors flex items-center justify-between ${
                  showHidden
                    ? 'bg-zinc-800 border-zinc-600 text-zinc-100'
                    : 'bg-zinc-900 border-zinc-800 text-zinc-300 hover:border-zinc-700'
                }`}
              >
                <span>{showHidden ? 'Close Hidden' : `Hidden (${totalHidden})`}</span>
                <span className="text-[10px] text-zinc-500">
                  {showHidden ? '▲' : '▼'}
                </span>
              </button>

              {showHidden && (
                <div className="space-y-3 rounded-lg bg-zinc-900 border border-zinc-800 p-2.5">
                  <div>
                    <h3 className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest mb-1.5">
                      Hidden Characters
                    </h3>
                    {hiddenCharacters.length === 0 ? (
                      <p className="text-xs text-zinc-600">No hidden characters.</p>
                    ) : (
                      <div className="space-y-1">
                        {hiddenCharacters.map((c) => (
                          <div
                            key={c.id}
                            className="flex justify-between items-center p-1.5 rounded bg-zinc-950/60"
                          >
                            <span className="text-xs truncate">{c.name}</span>
                            <button
                              type="button"
                              onClick={() => onToggleActive(c.id)}
                              className="text-xs text-violet-400 font-medium px-2 py-0.5 rounded hover:bg-zinc-800"
                            >
                              Activate
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {hiddenNpcs.length > 0 && (
                    <div className="pt-2 border-t border-zinc-800">
                      <h3 className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest mb-1.5">
                        Hidden NPCs
                      </h3>
                      <div className="space-y-1">
                        {hiddenNpcs.map((npc) => (
                          <div
                            key={npc.id}
                            className="flex justify-between items-center p-1.5 rounded bg-zinc-950/60"
                          >
                            <span className="text-xs truncate">{npc.name}</span>
                            <button
                              type="button"
                              onClick={() => onToggleNpcActive(npc.id)}
                              className="text-xs text-rose-400 font-medium px-2 py-0.5 rounded hover:bg-zinc-800"
                            >
                              Activate
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </nav>
        </>
      )}
    </header>
  );
}
