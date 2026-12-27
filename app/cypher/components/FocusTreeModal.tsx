'use client';

import { useEffect } from 'react';
import type { CypherCharacter } from '../../types/cypher';
import type { CypherCatalogPack } from '../../types/cypherCatalog';
import {
  getCharacterFocusOwnership,
  resolveCatalogFocus,
} from '../../lib/cypherProgression';
import { FocusSkillTree } from './FocusSkillTree';

interface FocusTreeModalProps {
  character: CypherCharacter;
  crdPack?: CypherCatalogPack | null;
  csrdPack?: CypherCatalogPack | null;
  isLoadingCatalog?: boolean;
  onClose: () => void;
  onOpenAdvance?: () => void;
}

export function FocusTreeModal({
  character,
  crdPack,
  csrdPack,
  isLoadingCatalog = false,
  onClose,
  onOpenAdvance,
}: FocusTreeModalProps) {
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose]);

  const catalogFocus = resolveCatalogFocus(character.sentence.focus, crdPack, csrdPack);
  const { ownedFocusAbilityNames, typeGrantedAbilityNames } =
    getCharacterFocusOwnership(character);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={`Focus Skill Tree — ${character.sentence.focus.name}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-4xl max-h-[90vh] flex flex-col rounded-xl bg-zinc-900 border border-zinc-700 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-4 py-3 bg-zinc-800/90 border-b border-zinc-700 flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm sm:text-base font-bold text-zinc-100">
                Focus Skill Tree: {character.sentence.focus.name || 'Unnamed Focus'}
              </h2>
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-zinc-950 border border-zinc-700 text-zinc-300 font-bold">
                Tier {character.tier}
              </span>
            </div>
            <p className="text-[11px] text-zinc-400 mt-0.5">
              {catalogFocus?.summary ||
                'What you have taken, what you can unlock next, and what later tiers hold.'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {onOpenAdvance && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenAdvance();
                }}
                className="px-2.5 py-1 rounded bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold transition-colors"
              >
                Advance / Spend XP
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-2.5 py-1 rounded bg-zinc-800 hover:bg-zinc-700 border border-zinc-600 text-zinc-200 text-xs font-bold transition-colors"
            >
              Close
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-4 overflow-y-auto flex-1 space-y-3">
          {isLoadingCatalog ? (
            <div className="py-12 text-center text-xs text-zinc-400">
              Loading Focus skill tree catalog…
            </div>
          ) : catalogFocus ? (
            <>
              <FocusSkillTree
                focus={catalogFocus}
                ownedFocusAbilityNames={ownedFocusAbilityNames}
                typeGrantedAbilityNames={typeGrantedAbilityNames}
                maxSelectableTier={character.tier}
                crdPack={crdPack}
                csrdPack={csrdPack}
                mode="view"
              />
              {catalogFocus.conversionNotes && catalogFocus.conversionNotes.length > 0 && (
                <div className="p-2.5 rounded bg-amber-950/30 border border-amber-900/60 text-[10px] text-amber-200 space-y-0.5">
                  {catalogFocus.conversionNotes.map((n, idx) => (
                    <div key={idx}>• {n}</div>
                  ))}
                </div>
              )}
            </>
          ) : (
            <div className="py-10 px-4 text-center space-y-2 rounded-lg border border-zinc-800 bg-zinc-950/60">
              <div className="text-sm font-bold text-zinc-200">
                No Catalog Skill Tree Found for &ldquo;{character.sentence.focus.name || 'Custom Focus'}&rdquo;
              </div>
              <p className="text-xs text-zinc-400 max-w-md mx-auto">
                This character uses a custom Focus name that does not match an entry in the 2026
                (OG-CRD) or Legacy (2015–2025 CSRD) catalog. You can link a catalog Focus anytime via{' '}
                <strong className="text-zinc-200">Edit → Focus → SRD</strong>.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
