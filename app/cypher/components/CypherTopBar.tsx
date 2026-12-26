'use client';

import { useSyncExternalStore } from 'react';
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
  onSelectCharacter: (id: string) => void;
  onToggleActive: (id: string) => void;
  onSelectNpc: (id: string) => void;
  onToggleNpcActive: (id: string) => void;
  onToggleShowHidden: () => void;
  onCreateNew: () => void;
  onOpenNpcModal: () => void;
  onOpenGmModal: () => void;
  onOpenCustomRoller: () => void;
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
  onSelectCharacter,
  onToggleActive,
  onSelectNpc,
  onToggleNpcActive,
  onToggleShowHidden,
  onCreateNew,
  onOpenNpcModal,
  onOpenGmModal,
  onOpenCustomRoller,
}: CypherTopBarProps) {
  const realtimeStatus = useSyncExternalStore(
    subscribeRealtimeStatus,
    getRealtimeStatusSnapshot,
    getServerRealtimeStatusSnapshot
  );

  return (
    <header className="sticky top-0 z-30 h-11 bg-zinc-950/95 backdrop-blur border-b border-zinc-800 px-2 flex items-center gap-2">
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
          className="px-2.5 py-1 rounded-md border border-zinc-800 text-[11px] text-zinc-300 hover:text-zinc-100 hover:border-zinc-700 transition-colors whitespace-nowrap"
        >
          New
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
            Roll d20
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
    </header>
  );
}
