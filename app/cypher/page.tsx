'use client';

import { useCallback, useRef, useState } from 'react';
import {
  CypherCharacter,
  DiceRollPreset,
  GmTask,
  NpcTarget,
} from '../types/cypher';
import {
  GENRE_OPTIONS,
  buildGmTaskPreset,
  formatCharacterSentence,
  makeId,
} from '../lib/cypherRules';
import { CharacterSheetView } from './components/CharacterSheetView';
import { CharacterSheetEditor } from './components/CharacterSheetEditor';
import { CharacterCreationWizard } from './components/CharacterCreationWizard';
import { CypherTopBar } from './components/CypherTopBar';
import { DiceRollerModal } from './components/DiceRollerModal';
import { GmTaskModal } from './components/GmTaskModal';
import { NpcCreateModal } from './components/NpcCreateModal';
import { NpcSheetView } from './components/NpcSheetView';
import { ReferenceModal } from './components/ReferenceModal';
import { RollLog } from './components/RollLog';
import { useCharacters } from './hooks/useCharacters';
import { useNpcs } from './hooks/useNpcs';
import { useGameLog } from './hooks/useGameLog';
import { useGmTasks } from './hooks/useGmTasks';

interface RollerSession {
  key: number;
  preset: DiceRollPreset;
}

type ErrorSource = 'characters' | 'npcs' | 'gameLog' | 'gmTasks' | 'intrusion';
type DomainErrors = Partial<Record<ErrorSource, string>>;

export default function CypherDashboard() {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [createMode, setCreateMode] = useState<'wizard' | 'blank'>('wizard');
  const [showHidden, setShowHidden] = useState(false);
  const [showRollSidebar, setShowRollSidebar] = useState(true);
  const [mobileView, setMobileView] = useState<'sheet' | 'log'>('sheet');
  const [showGmModal, setShowGmModal] = useState(false);
  const [showRefModal, setShowRefModal] = useState(false);
  const [rollerSession, setRollerSession] = useState<RollerSession | null>(null);
  const [expandedNpcId, setExpandedNpcId] = useState<string | null>(null);
  const [showNpcModal, setShowNpcModal] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [errors, setErrors] = useState<DomainErrors>({});

  const rollerKeyRef = useRef(0);

  const setDomainError = useCallback((source: ErrorSource, message: string | null) => {
    setErrors((prev) => {
      if (message === null) {
        if (!(source in prev)) return prev;
        const next = { ...prev };
        delete next[source];
        return next;
      }
      if (prev[source] === message) return prev;
      return { ...prev, [source]: message };
    });
  }, []);

  const onCharactersError = useCallback(
    (message: string | null) => setDomainError('characters', message),
    [setDomainError]
  );
  const onNpcsError = useCallback(
    (message: string | null) => setDomainError('npcs', message),
    [setDomainError]
  );
  const onGameLogError = useCallback(
    (message: string | null) => setDomainError('gameLog', message),
    [setDomainError]
  );
  const onGmTasksError = useCallback(
    (message: string | null) => setDomainError('gmTasks', message),
    [setDomainError]
  );

  const {
    characters,
    activeIds,
    isLoadingCharacters,
    createCharacter,
    persistCharacter,
    deleteCharacter,
    toggleActive,
    activateCharacters,
  } = useCharacters({ onError: onCharactersError });

  const {
    npcs,
    activeIds: activeNpcIds,
    createNpc,
    updateNpc,
    deleteNpc,
    toggleActive: toggleNpcActive,
  } = useNpcs({ onError: onNpcsError });

  const {
    rollLog,
    isLoadingLog,
    persistLogEntries,
    logRoll,
    addNote,
    quickRollD20,
    clearLog,
  } = useGameLog({ onError: onGameLogError });

  const {
    pendingTasks,
    pendingCountByPc,
    assignTasks,
    addCoopAction,
    resolveTask,
    cancelTask,
  } = useGmTasks({
    onPersistLogEntries: persistLogEntries,
    onLogRoll: logRoll,
    onActivateCharacters: activateCharacters,
    onError: onGmTasksError,
  });

  const handleOpenRoller = (preset: DiceRollPreset) => {
    rollerKeyRef.current += 1;
    setRollerSession({ key: rollerKeyRef.current, preset });
  };

  const handleCloseRoller = () => {
    setRollerSession(null);
  };

  const handleCreateNpc = async (npc: NpcTarget) => {
    const created = await createNpc(npc);
    if (created) {
      setShowNpcModal(false);
    }
  };

  const handleToggleNpcActive = (id: string) => {
    toggleNpcActive(id);
    setExpandedNpcId((prev) => (prev === id ? null : prev));
  };

  const handleDeleteNpc = async (id: string) => {
    const deleted = await deleteNpc(id);
    if (deleted) {
      setExpandedNpcId((prev) => (prev === id ? null : prev));
    }
  };

  const handleSelectTaskFromLog = (task: GmTask) => {
    const pc = characters.find((c) => c.id === task.assignedPcId);
    if (!pc) return;
    setIsCreating(false);
    setEditingId(null);
    activateCharacters([pc.id]);
    setExpandedId(pc.id);
    setMobileView('sheet');
    handleOpenRoller(buildGmTaskPreset(task, pc));
  };

  const handleCreateNew = () => {
    setExpandedId(null);
    setExpandedNpcId(null);
    setEditingId(null);
    setCreateMode('wizard');
    setIsCreating(true);
    setMobileView('sheet');
  };

  const handleCreateCharacter = async (char: CypherCharacter) => {
    const newChar = await createCharacter(char);
    if (newChar) {
      setIsCreating(false);
      setExpandedId(newChar.id);
    }
  };

  const handleToggleActive = (id: string) => {
    toggleActive(id);
    setExpandedId((prev) => (prev === id ? null : prev));
  };

  const handleDeleteCharacter = async (id: string) => {
    const deleted = await deleteCharacter(id);
    if (deleted) {
      setExpandedId((prev) => (prev === id ? null : prev));
    }
  };

  const handleTriggerIntrusion = async ({
    targetPcId,
    allyPcId,
    description,
    awardXp,
  }: {
    targetPcId: string;
    allyPcId?: string;
    description: string;
    awardXp: boolean;
  }) => {
    const target = characters.find((c) => c.id === targetPcId);
    const ally = allyPcId ? characters.find((c) => c.id === allyPcId) : undefined;
    if (!target) return;

    if (awardXp) {
      const updatedTarget: CypherCharacter = {
        ...target,
        advancement: {
          ...target.advancement,
          xpCurrent: target.advancement.xpCurrent + 1,
          xpTotalEarned: target.advancement.xpTotalEarned + 1,
        },
      };
      const saves: Array<Promise<boolean>> = [persistCharacter(updatedTarget)];
      if (ally && ally.id !== target.id) {
        const updatedAlly: CypherCharacter = {
          ...ally,
          advancement: {
            ...ally.advancement,
            xpCurrent: ally.advancement.xpCurrent + 1,
            xpTotalEarned: ally.advancement.xpTotalEarned + 1,
          },
        };
        saves.push(persistCharacter(updatedAlly));
      }
      const results = await Promise.all(saves);
      if (results.some((ok) => !ok)) {
        setDomainError(
          'intrusion',
          'GM intrusion XP could not be saved for one or more characters. The intrusion was not logged.'
        );
        return;
      }
      setDomainError('intrusion', null);
    }

    logRoll({
      id: makeId('log'),
      timestamp: new Date().toISOString(),
      entryType: 'gm_intrusion',
      characterId: target.id,
      characterName: target.name,
      kind: 'custom',
      label: 'GM Intrusion',
      intrusionXpAwarded: awardXp ? 1 : 0,
      intrusionTargetName: target.name,
      intrusionAllyName: awardXp ? ally?.name : undefined,
      summary: description,
    });
  };

  const saveCharacterFromEditor = async (char: CypherCharacter) => {
    if (isSaving) return;
    setIsSaving(true);
    try {
      const saved = await persistCharacter(char);
      if (saved) {
        setEditingId(null);
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleSelectCharacter = (id: string) => {
    setIsCreating(false);
    setExpandedNpcId(null);
    setExpandedId((prev) => (prev === id && mobileView !== 'log' ? null : id));
    setMobileView('sheet');
  };

  const handleSelectNpc = (id: string) => {
    setIsCreating(false);
    setExpandedId(null);
    setEditingId(null);
    setExpandedNpcId((prev) => (prev === id && mobileView !== 'log' ? null : id));
    setMobileView('sheet');
  };

  const handleOpenCustomRoller = () => {
    handleOpenRoller({
      label: 'Custom d20 Task Roll',
      kind: 'custom',
      stat: 'speed',
      baseDifficulty: 3,
    });
  };

  const activeCharacters = characters.filter((c) => activeIds.has(c.id));
  const hiddenCharacters = characters.filter((c) => !activeIds.has(c.id));
  const activeNpcs = npcs.filter((n) => activeNpcIds.has(n.id));
  const hiddenNpcs = npcs.filter((n) => !activeNpcIds.has(n.id));
  const expandedChar = characters.find((c) => c.id === expandedId) ?? null;
  const expandedNpc = activeNpcs.find((n) => n.id === expandedNpcId) ?? null;

  const handleQuickRollD20 = (comment?: string) =>
    quickRollD20(
      comment,
      expandedChar ? { id: expandedChar.id, name: expandedChar.name } : undefined
    );
  const expandedCharPendingTasks = expandedChar
    ? pendingTasks.filter((t) => t.assignedPcId === expandedChar.id)
    : [];
  const gmDefaultSelectedIds = expandedChar ? [expandedChar.id] : undefined;

  return (
    <div className="min-h-screen flex flex-col bg-zinc-950 text-zinc-100 font-[family-name:var(--font-geist-mono)]">
      {/* Condensed Top Bar: Character Quick Switcher + Actions */}
      <CypherTopBar
        activeCharacters={activeCharacters}
        hiddenCharacters={hiddenCharacters}
        activeNpcs={activeNpcs}
        hiddenNpcs={hiddenNpcs}
        isLoadingCharacters={isLoadingCharacters}
        expandedId={expandedId}
        expandedNpcId={expandedNpcId}
        hasExpandedChar={!!expandedChar}
        pendingCountByPc={pendingCountByPc}
        pendingTasksCount={pendingTasks.length}
        showHidden={showHidden}
        mobileView={mobileView}
        gameLogCount={rollLog.length}
        onToggleMobileView={() =>
          setMobileView((prev) => (prev === 'sheet' ? 'log' : 'sheet'))
        }
        onSelectCharacter={handleSelectCharacter}
        onToggleActive={handleToggleActive}
        onSelectNpc={handleSelectNpc}
        onToggleNpcActive={handleToggleNpcActive}
        onToggleShowHidden={() => setShowHidden((prev) => !prev)}
        onCreateNew={handleCreateNew}
        onOpenNpcModal={() => setShowNpcModal(true)}
        onOpenGmModal={() => setShowGmModal(true)}
        onOpenCustomRoller={handleOpenCustomRoller}
        onOpenReference={() => setShowRefModal(true)}
      />

      {/* Main Content + Desktop Collapsible Activity Sidebar */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0">
        {/* Character Sheet Area */}
        <main
          className={`flex-1 min-w-0 p-2 lg:pb-4 ${
            mobileView === 'log' ? 'pb-2' : 'pb-8'
          }`}
        >
          {Object.entries(errors).map(([source, message]) =>
            message ? (
              <div
                key={source}
                role="alert"
                className="mb-2 flex items-center justify-between gap-2 rounded-lg border border-red-900 bg-red-950/50 px-3 py-2 text-xs text-red-300"
              >
                <span>{message}</span>
                <button
                  type="button"
                  onClick={() => setDomainError(source as ErrorSource, null)}
                  className="text-red-400 hover:text-red-200"
                  aria-label={`Dismiss ${source} error`}
                >
                  ×
                </button>
              </div>
            ) : null
          )}

          <div className={mobileView === 'log' ? 'hidden lg:block' : ''}>

          {expandedChar || isCreating ? (
            <div className="w-full bg-zinc-900 border border-zinc-800 rounded-lg overflow-hidden shadow-2xl">
              {/* Title Bar */}
              <div className="bg-zinc-800/90 px-3 py-2 flex flex-wrap justify-between items-center gap-2 border-b border-zinc-700">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-lg font-bold">
                      {isCreating ? 'New 2026 Cypher Character' : expandedChar?.name}
                    </h2>
                    {!isCreating && expandedChar && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-zinc-950 border border-zinc-700 text-zinc-400">
                        {GENRE_OPTIONS.find((g) => g.id === expandedChar.genre)?.label ??
                          expandedChar.genre}
                      </span>
                    )}
                  </div>
                  {!isCreating && expandedChar && (
                    <p className="text-xs text-zinc-400">
                      {formatCharacterSentence(expandedChar)}
                    </p>
                  )}
                </div>
                <div className="flex gap-2">
                  {isCreating ? (
                    <button
                      type="button"
                      onClick={() => setIsCreating(false)}
                      className="px-3 py-1 rounded-full bg-zinc-100 text-zinc-950 text-xs font-bold hover:bg-white transition-colors"
                    >
                      Cancel
                    </button>
                  ) : (
                    expandedChar && (
                      <>
                        {editingId === expandedChar.id ? (
                          <>
                            <button
                              type="submit"
                              form="character-sheet-editor-form"
                              disabled={isSaving}
                              aria-busy={isSaving}
                              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-violet-600 text-white text-xs font-bold hover:bg-violet-500 disabled:opacity-70 disabled:cursor-not-allowed transition-colors"
                            >
                              {isSaving && (
                                <span
                                  className="h-3 w-3 rounded-full border-2 border-white/40 border-t-white animate-spin"
                                  aria-hidden="true"
                                />
                              )}
                              {isSaving ? 'Saving...' : 'Save'}
                            </button>
                            <button
                              type="button"
                              disabled={isSaving}
                              onClick={() => setEditingId(null)}
                              className="px-3 py-1 rounded-full bg-zinc-100 text-zinc-950 text-xs font-bold hover:bg-white disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                            >
                              Cancel
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setEditingId(expandedChar.id)}
                            className="px-3 py-1 rounded-full bg-zinc-100 text-zinc-950 text-xs font-bold hover:bg-white transition-colors"
                          >
                            Edit
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={isSaving}
                          onClick={() => handleDeleteCharacter(expandedChar.id)}
                          className="px-3 py-1 rounded-full border border-red-900 text-red-400 text-xs hover:bg-red-950/30 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                        >
                          Delete
                        </button>
                      </>
                    )
                  )}
                </div>
              </div>

              <div className="p-3">
                {isCreating ? (
                  createMode === 'wizard' ? (
                    <CharacterCreationWizard
                      key="wizard"
                      onCreate={handleCreateCharacter}
                      onSwitchToBlank={() => setCreateMode('blank')}
                    />
                  ) : (
                    <div className="space-y-2">
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() => setCreateMode('wizard')}
                          className="text-[11px] text-violet-400 hover:text-violet-300 underline underline-offset-2"
                        >
                          ← Switch back to guided character wizard
                        </button>
                      </div>
                      <CharacterSheetEditor
                        key="new"
                        onSave={handleCreateCharacter}
                        isNew={true}
                      />
                    </div>
                  )
                ) : expandedChar && editingId === expandedChar.id ? (
                  <CharacterSheetEditor
                    key={expandedChar.id}
                    formId="character-sheet-editor-form"
                    character={expandedChar}
                    onSave={saveCharacterFromEditor}
                    isSaving={isSaving}
                  />
                ) : (
                  expandedChar && (
                    <CharacterSheetView
                      key={expandedChar.id}
                      character={expandedChar}
                      onUpdate={persistCharacter}
                      onOpenRoller={handleOpenRoller}
                      onLogRoll={logRoll}
                      pendingTasks={expandedCharPendingTasks}
                      allCharacters={characters}
                      onAddCoopAction={addCoopAction}
                      onCancelTask={cancelTask}
                    />
                  )
                )}
              </div>
            </div>
          ) : expandedNpc ? (
            <NpcSheetView
              key={expandedNpc.id}
              target={expandedNpc}
              characters={characters}
              activeCharacterIds={activeCharacters.map((c) => c.id)}
              onAssignTasks={assignTasks}
              onUpdate={updateNpc}
              onDelete={handleDeleteNpc}
              onClose={() => setExpandedNpcId(null)}
            />
          ) : (
            <div className="flex items-center justify-center h-48 text-xs text-zinc-500">
              Select a character or target from the top bar, or click + PC / + NPC.
            </div>
          )}
          </div>

          {/* Mobile / Tablet Game Log View */}
          <div
            className={
              mobileView === 'log'
                ? 'lg:hidden h-[calc(100vh-3.75rem)]'
                : 'hidden'
            }
          >
            <RollLog
              entries={rollLog}
              pendingTasks={pendingTasks}
              isLoading={isLoadingLog}
              onClear={clearLog}
              onAddNote={addNote}
              onQuickRollD20={handleQuickRollD20}
              onSelectTask={handleSelectTaskFromLog}
              onCancelTask={cancelTask}
              variant="inline"
              fullHeight={true}
            />
          </div>
        </main>

        {/* Desktop Right Collapsible Game Log Sidebar */}
        <div className="hidden lg:flex flex-shrink-0 sticky top-11 h-[calc(100vh-2.75rem)]">
          {showRollSidebar ? (
            <aside className="w-80 h-full">
              <RollLog
                entries={rollLog}
                pendingTasks={pendingTasks}
                isLoading={isLoadingLog}
                onClear={clearLog}
                onAddNote={addNote}
                onQuickRollD20={handleQuickRollD20}
                onSelectTask={handleSelectTaskFromLog}
                onCancelTask={cancelTask}
                variant="sidebar"
                onCollapse={() => setShowRollSidebar(false)}
              />
            </aside>
          ) : (
            <button
              type="button"
              onClick={() => setShowRollSidebar(true)}
              className="w-9 h-full border-l border-zinc-800 bg-zinc-900/50 hover:bg-zinc-900 text-zinc-400 hover:text-zinc-200 flex flex-col items-center justify-start pt-3 gap-2 transition-colors"
              title="Expand game log"
              aria-label="Expand game log sidebar"
            >
              <span className="text-xs leading-none">«</span>
              <span className="text-[10px] font-bold uppercase tracking-widest [writing-mode:vertical-rl]">
                Log{rollLog.length > 0 ? ` (${rollLog.length})` : ''}
                {pendingTasks.length > 0 ? ` · ${pendingTasks.length}!` : ''}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Interactive Dice Roller Modal */}
      {expandedChar && rollerSession && (
        <DiceRollerModal
          key={rollerSession.key}
          character={expandedChar}
          preset={rollerSession.preset}
          targets={activeNpcs}
          onUpdateTarget={updateNpc}
          onClose={handleCloseRoller}
          onLogRoll={logRoll}
          onUpdateCharacter={persistCharacter}
          onResolveTask={resolveTask}
        />
      )}

      {/* GM Task Request & Intrusion Modal */}
      {showGmModal && (
        <GmTaskModal
          characters={characters}
          activeCharacterIds={activeCharacters.map((c) => c.id)}
          npcs={activeNpcs}
          defaultSelectedIds={gmDefaultSelectedIds}
          onClose={() => setShowGmModal(false)}
          onAssignTasks={assignTasks}
          onTriggerIntrusion={handleTriggerIntrusion}
        />
      )}

      {/* Quick-Create NPC / Object Modal */}
      {showNpcModal && (
        <NpcCreateModal
          onClose={() => setShowNpcModal(false)}
          onCreate={handleCreateNpc}
        />
      )}

      {/* OG-CRD (2026) Quick Reference Modal */}
      {showRefModal && (
        <ReferenceModal
          onClose={() => setShowRefModal(false)}
          defaultFocusName={expandedChar?.sentence.focus?.name}
        />
      )}
    </div>
  );
}
