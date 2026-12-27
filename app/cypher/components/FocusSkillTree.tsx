'use client';

import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Tier } from '../../types/cypher';
import type { CatalogFocus, CypherCatalogPack } from '../../types/cypherCatalog';
import {
  findAbilityByName,
  formatAbilityCost,
  formatActionTimingLabel,
} from '../../lib/cypherCatalog';
import {
  FocusTreeEdge,
  FocusTreeGraph,
  FocusTreeNode,
  buildFocusTreeGraph,
  normalizeAbilityKey,
  stripAbilityVersionSuffix,
} from '../../lib/cypherProgression';

interface MeasuredEdge {
  edge: FocusTreeEdge;
  path: string;
  isHighlighted: boolean;
  isDirectFocus: boolean;
}

export interface FocusSkillTreeProps {
  focus: CatalogFocus;
  /** Ability names already owned through this Focus (excluding current draft selections) */
  ownedFocusAbilityNames: string[];
  /** Ability names granted by Type / Flavor (highlighted & count for prerequisites) */
  typeGrantedAbilityNames?: string[];
  /** Highest tier currently eligible for selection */
  maxSelectableTier: Tier;
  crdPack?: CypherCatalogPack | null;
  csrdPack?: CypherCatalogPack | null;
  /**
   * - 'view': read-only interactive inspector
   * - 'pick_tier1': multi-select Tier 1 nodes (e.g. pick 2 during creation), live-highlighting unlocked Tier 2 paths
   * - 'pick_single': select 1 eligible node at <= maxSelectableTier (used for Advancement / Tier-Up)
   */
  mode?: 'view' | 'pick_tier1' | 'pick_single';
  /** Currently selected node names in interactive modes */
  selectedNames?: string[];
  /** Max selections for 'pick_tier1' (defaults to 2) */
  maxSelections?: number;
  /** Callback when a node is toggled/selected in interactive modes */
  onToggleSelect?: (canonicalNodeName: string) => void;
  /** Optional GM override allowing selection of any unowned node regardless of prerequisites/tier */
  allowPrereqOverride?: boolean;
  /** Compact spacing for tighter containers */
  compact?: boolean;
}

export function FocusSkillTree({
  focus,
  ownedFocusAbilityNames,
  typeGrantedAbilityNames = [],
  maxSelectableTier,
  crdPack,
  csrdPack,
  mode = 'view',
  selectedNames = [],
  maxSelections = 2,
  onToggleSelect,
  allowPrereqOverride = false,
  compact = false,
}: FocusSkillTreeProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const nodeRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const [svgSize, setSvgSize] = useState<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });
  const [measuredEdges, setMeasuredEdges] = useState<MeasuredEdge[]>([]);
  const [inspectedNodeName, setInspectedNodeName] = useState<string | null>(null);
  const [hoveredNodeName, setHoveredNodeName] = useState<string | null>(null);

  const selectedKeySet = useMemo(
    () => new Set(selectedNames.map(normalizeAbilityKey)),
    [selectedNames]
  );

  // In pick_tier1 mode, treat draft-selected Tier 1 nodes as owned for downstream preview so Tier 2+ paths light up live!
  const effectiveOwnedFocusNames = useMemo(() => {
    if (mode === 'pick_tier1') {
      return [...ownedFocusAbilityNames, ...selectedNames];
    }
    return ownedFocusAbilityNames;
  }, [mode, ownedFocusAbilityNames, selectedNames]);

  const graph: FocusTreeGraph = useMemo(
    () =>
      buildFocusTreeGraph({
        focus,
        ownedFocusAbilityNames: effectiveOwnedFocusNames,
        typeGrantedAbilityNames,
        maxSelectableTier,
        crdPack,
        csrdPack,
      }),
    [
      focus,
      effectiveOwnedFocusNames,
      typeGrantedAbilityNames,
      maxSelectableTier,
      crdPack,
      csrdPack,
    ]
  );

  const activeFocusNodeName = hoveredNodeName ?? inspectedNodeName;

  const isNodeSelectable = useCallback(
    (node: FocusTreeNode): boolean => {
      if (mode === 'view' || !onToggleSelect) return false;
      const isDraftSelected = selectedKeySet.has(normalizeAbilityKey(node.name));
      if (isDraftSelected) return true;

      if (mode === 'pick_tier1') {
        if (focus.progressionMode !== 'tree_choice') return false;
        return node.tier === 1;
      }

      if (mode === 'pick_single') {
        if (node.status === 'owned_focus') return false;
        if (allowPrereqOverride) return true;
        return node.status === 'eligible';
      }

      return false;
    },
    [mode, onToggleSelect, selectedKeySet, focus.progressionMode, allowPrereqOverride]
  );

  // Measure DOM node centers and compute SVG paths
  const recomputeEdges = useCallback(() => {
    const container = containerRef.current;
    if (!container) return;
    const cRect = container.getBoundingClientRect();
    if (cRect.width === 0 || cRect.height === 0) return;

    setSvgSize({ width: cRect.width, height: cRect.height });

    const rects = new Map<
      string,
      { left: number; right: number; top: number; bottom: number; cx: number; cy: number }
    >();
    for (const [name, el] of nodeRefs.current.entries()) {
      const r = el.getBoundingClientRect();
      const left = r.left - cRect.left;
      const right = r.right - cRect.left;
      const top = r.top - cRect.top;
      const bottom = r.bottom - cRect.top;
      rects.set(name, {
        left,
        right,
        top,
        bottom,
        cx: (left + right) / 2,
        cy: (top + bottom) / 2,
      });
    }

    const nextEdges: MeasuredEdge[] = [];
    for (const edge of graph.edges) {
      const fromRect = rects.get(edge.from);
      const toRect = rects.get(edge.to);
      if (!fromRect || !toRect) continue;

      const isDirectFocus =
        activeFocusNodeName !== null &&
        (edge.from === activeFocusNodeName || edge.to === activeFocusNodeName);

      let path = '';
      if (edge.kind === 'lateral') {
        const leftRect = fromRect.cx <= toRect.cx ? fromRect : toRect;
        const rightRect = fromRect.cx <= toRect.cx ? toRect : fromRect;
        const horizontalGap = rightRect.left - leftRect.right;

        // If cards are on the same row and directly adjacent, draw a straight horizontal bar;
        // if another card sits between them (or wrapped), draw a subtle top arc.
        const sameVisualRow = Math.abs(leftRect.cy - rightRect.cy) < 16;
        if (sameVisualRow && horizontalGap > 0 && horizontalGap < 64) {
          const y = (leftRect.cy + rightRect.cy) / 2;
          path = `M ${leftRect.right} ${y} L ${rightRect.left} ${y}`;
        } else {
          const startX = leftRect.cx;
          const startY = leftRect.top;
          const endX = rightRect.cx;
          const endY = rightRect.top;
          const midX = (startX + endX) / 2;
          const arcY = Math.min(startY, endY) - 16;
          path = `M ${startX} ${startY} Q ${midX} ${arcY} ${endX} ${endY}`;
        }
      } else {
        const startX = fromRect.cx;
        const startY = fromRect.bottom;
        const endX = toRect.cx;
        const endY = toRect.top;
        const dy = Math.max(18, (endY - startY) * 0.5);
        path = `M ${startX} ${startY} C ${startX} ${startY + dy}, ${endX} ${endY - dy}, ${endX} ${endY}`;
      }

      nextEdges.push({
        edge,
        path,
        isHighlighted: edge.isActive || isDirectFocus,
        isDirectFocus,
      });
    }

    setMeasuredEdges(nextEdges);
  }, [graph.edges, activeFocusNodeName]);

  useLayoutEffect(() => {
    recomputeEdges();
    const container = containerRef.current;
    if (!container || typeof ResizeObserver === 'undefined') return;

    const observer = new ResizeObserver(() => {
      recomputeEdges();
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, [recomputeEdges, graph.tiers]);

  const inspectedNode = useMemo(() => {
    if (inspectedNodeName && graph.nodesByName[inspectedNodeName]) {
      return graph.nodesByName[inspectedNodeName];
    }
    if (selectedNames.length > 0) {
      const lastKey = normalizeAbilityKey(selectedNames[selectedNames.length - 1]);
      const match = Object.values(graph.nodesByName).find(
        (n) => normalizeAbilityKey(n.name) === lastKey
      );
      if (match) return match;
    }
    return graph.tiers[0]?.nodes[0] ?? null;
  }, [inspectedNodeName, graph, selectedNames]);

  const handleNodeClick = (node: FocusTreeNode) => {
    setInspectedNodeName(node.name);
    if (isNodeSelectable(node) && onToggleSelect) {
      onToggleSelect(node.name);
    }
  };

  const setNodeRef = (name: string) => (el: HTMLButtonElement | null) => {
    if (el) {
      nodeRefs.current.set(name, el);
    } else {
      nodeRefs.current.delete(name);
    }
  };

  return (
    <div className="space-y-3">
      {/* Legend & Mode Summary */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[10px]">
        <div className="flex flex-wrap items-center gap-2 text-zinc-400">
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-sm bg-violet-500/80 border border-violet-300 inline-block" />
            Owned / Selected
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-sm bg-sky-500/60 border border-sky-400 inline-block" />
            Granted by Type
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500/30 border border-emerald-400 inline-block" />
            Eligible Next
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-sm bg-zinc-900 border border-zinc-700 inline-block" />
            Locked / Future
          </span>
        </div>
        <span
          className={`px-1.5 py-0.5 rounded border text-[9px] font-bold ${
            graph.progressionMode === 'tree_choice'
              ? 'bg-emerald-950/40 border-emerald-800 text-emerald-300'
              : 'bg-amber-950/40 border-amber-800 text-amber-300'
          }`}
        >
          {graph.progressionMode === 'tree_choice'
            ? '2026 Focus Skill Tree'
            : 'Legacy Linear Progression (Tiers 1–6)'}
        </span>
      </div>

      {/* Flowchart Container */}
      <div className="rounded-lg border border-zinc-800 bg-zinc-950/80 p-3 overflow-x-auto">
        <div
          ref={containerRef}
          className={`relative min-w-[460px] ${compact ? 'space-y-5' : 'space-y-7'}`}
        >
          {/* SVG Connectors Layer */}
          {svgSize.width > 0 && svgSize.height > 0 && (
            <svg
              width={svgSize.width}
              height={svgSize.height}
              className="absolute inset-0 pointer-events-none z-0 overflow-visible"
              aria-hidden="true"
            >
              <defs>
                <marker
                  id={`arrow-muted-${focus.id}`}
                  viewBox="0 0 8 8"
                  refX="6"
                  refY="4"
                  markerWidth="5"
                  markerHeight="5"
                  orient="auto"
                >
                  <path d="M 0 1 L 7 4 L 0 7 z" fill="#52525b" />
                </marker>
                <marker
                  id={`arrow-active-${focus.id}`}
                  viewBox="0 0 8 8"
                  refX="6"
                  refY="4"
                  markerWidth="5"
                  markerHeight="5"
                  orient="auto"
                >
                  <path d="M 0 1 L 7 4 L 0 7 z" fill="#a78bfa" />
                </marker>
                <marker
                  id={`arrow-focus-${focus.id}`}
                  viewBox="0 0 8 8"
                  refX="6"
                  refY="4"
                  markerWidth="5.5"
                  markerHeight="5.5"
                  orient="auto"
                >
                  <path d="M 0 1 L 7 4 L 0 7 z" fill="#34d399" />
                </marker>
              </defs>

              {/* Render inactive edges first, then highlighted edges on top */}
              {measuredEdges
                .slice()
                .sort((a, b) => Number(a.isHighlighted) - Number(b.isHighlighted))
                .map(({ edge, path, isHighlighted, isDirectFocus }) => {
                  const stroke = isDirectFocus
                    ? '#34d399'
                    : isHighlighted
                      ? '#a78bfa'
                      : '#3f3f46';
                  const strokeWidth = isDirectFocus ? 2.25 : isHighlighted ? 1.8 : 1.2;
                  const markerEnd =
                    edge.kind === 'vertical'
                      ? isDirectFocus
                        ? `url(#arrow-focus-${focus.id})`
                        : isHighlighted
                          ? `url(#arrow-active-${focus.id})`
                          : `url(#arrow-muted-${focus.id})`
                      : undefined;
                  return (
                    <path
                      key={edge.id}
                      d={path}
                      fill="none"
                      stroke={stroke}
                      strokeWidth={strokeWidth}
                      strokeDasharray={edge.kind === 'lateral' ? '4 3' : undefined}
                      strokeOpacity={isDirectFocus ? 1 : isHighlighted ? 0.9 : 0.65}
                      markerEnd={markerEnd}
                    />
                  );
                })}
            </svg>
          )}

          {/* Tier Rows */}
          {graph.tiers.map((row) => {
            const isTierUnlocked = row.tier <= maxSelectableTier;
            return (
              <div key={row.tier} className="relative z-10 flex items-center gap-3">
                {/* Tier Rail Badge */}
                <div
                  className={`w-14 shrink-0 text-center py-1 rounded border text-[9px] font-bold uppercase tracking-wider ${
                    isTierUnlocked
                      ? 'bg-zinc-900 border-zinc-700 text-zinc-200'
                      : 'bg-zinc-950 border-zinc-800/70 text-zinc-600'
                  }`}
                >
                  Tier {row.tier}
                </div>

                {/* Nodes in this Tier */}
                <div className="flex-1 flex flex-wrap justify-center gap-3 sm:gap-4">
                  {row.nodes.map((node) => {
                    const isDraftSelected = selectedKeySet.has(normalizeAbilityKey(node.name));
                    const isInspected = inspectedNode?.name === node.name;
                    const selectable = isNodeSelectable(node);
                    const isOwned =
                      node.status === 'owned_focus' ||
                      node.status === 'granted_by_type' ||
                      isDraftSelected;

                    const isConnectedToActive =
                      activeFocusNodeName !== null &&
                      activeFocusNodeName !== node.name &&
                      (node.prerequisites.includes(activeFocusNodeName) ||
                        node.connectsTo.includes(activeFocusNodeName));

                    // Determine visual styling by state
                    let cardStyle =
                      'bg-zinc-950/90 border-zinc-800 text-zinc-500 hover:border-zinc-600';
                    let badgeText: string | null = null;
                    let badgeStyle = 'bg-zinc-900 text-zinc-400 border-zinc-700';

                    if (isDraftSelected) {
                      cardStyle =
                        'bg-violet-600/30 border-violet-400 text-zinc-100 shadow-sm shadow-violet-950/60';
                      badgeText = '✓ Selected';
                      badgeStyle = 'bg-violet-500/30 text-violet-200 border-violet-400/70';
                    } else if (node.status === 'owned_focus') {
                      cardStyle =
                        'bg-violet-950/55 border-violet-500/80 text-violet-100 hover:border-violet-400';
                      badgeText = '✓ Owned';
                      badgeStyle = 'bg-violet-900/60 text-violet-200 border-violet-500/60';
                    } else if (node.status === 'granted_by_type') {
                      cardStyle =
                        'bg-sky-950/45 border-sky-500/70 text-sky-100 hover:border-sky-400';
                      badgeText = 'Type';
                      badgeStyle = 'bg-sky-900/60 text-sky-200 border-sky-500/60';
                    } else if (node.status === 'eligible' || (selectable && allowPrereqOverride)) {
                      cardStyle =
                        'bg-zinc-900 border-emerald-500/70 text-zinc-100 hover:border-emerald-400 hover:bg-emerald-950/30';
                      badgeText = mode === 'view' ? 'Eligible' : 'Pick';
                      badgeStyle = 'bg-emerald-950/70 text-emerald-300 border-emerald-600/70';
                    } else if (node.status === 'future_tier' && node.prereqMet) {
                      cardStyle =
                        'bg-zinc-900/70 border-zinc-700 text-zinc-300 hover:border-zinc-500';
                      badgeText = `T${node.tier} ready`;
                      badgeStyle = 'bg-zinc-900 text-violet-300/90 border-violet-800/70';
                    } else if (node.status === 'locked_prereq') {
                      cardStyle =
                        'bg-zinc-950 border-zinc-800 text-zinc-400 hover:border-zinc-600';
                      badgeText = 'Locked';
                      badgeStyle = 'bg-zinc-950 text-zinc-500 border-zinc-800';
                    }

                    const ringClass = isInspected
                      ? 'ring-2 ring-amber-400/80 ring-offset-1 ring-offset-zinc-950'
                      : isConnectedToActive
                        ? 'ring-1 ring-emerald-400/70'
                        : '';

                    const costLabel = node.ability ? formatAbilityCost(node.ability) : null;
                    const timingLabel = node.ability
                      ? formatActionTimingLabel(node.ability.actionType)
                      : null;

                    return (
                      <button
                        key={node.name}
                        ref={setNodeRef(node.name)}
                        type="button"
                        onClick={() => handleNodeClick(node)}
                        onMouseEnter={() => setHoveredNodeName(node.name)}
                        onMouseLeave={() => setHoveredNodeName(null)}
                        aria-pressed={mode !== 'view' ? isDraftSelected : undefined}
                        className={`relative text-left rounded-lg border transition-all ${
                          compact ? 'w-36 px-2 py-1.5' : 'w-44 px-2.5 py-2'
                        } ${cardStyle} ${ringClass} ${
                          selectable ? 'cursor-pointer' : 'cursor-pointer'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-1">
                          <span className="text-[11px] font-bold leading-snug">
                            {node.displayName}
                          </span>
                          {badgeText && (
                            <span
                              className={`shrink-0 text-[8px] px-1 py-0.5 rounded border font-bold uppercase tracking-wide ${badgeStyle}`}
                            >
                              {badgeText}
                            </span>
                          )}
                        </div>

                        {node.alternatives.length > 0 && (
                          <div className="text-[9px] text-amber-300/90 mt-0.5 leading-tight">
                            or {node.alternatives.map(stripAbilityVersionSuffix).join(' / ')}
                            {node.ownedAlternativeName &&
                              normalizeAbilityKey(node.ownedAlternativeName) !==
                                normalizeAbilityKey(node.name) && (
                                <span className="text-violet-300">
                                  {' '}
                                  (took {stripAbilityVersionSuffix(node.ownedAlternativeName)})
                                </span>
                              )}
                          </div>
                        )}

                        {(costLabel || timingLabel) && (
                          <div
                            className={`text-[9px] mt-0.5 truncate ${
                              isOwned || node.status === 'eligible'
                                ? 'text-zinc-300/80'
                                : 'text-zinc-500'
                            }`}
                          >
                            {[costLabel, timingLabel].filter(Boolean).join(' · ')}
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Mode Selection Guidance Banner */}
      {mode === 'pick_tier1' && focus.progressionMode === 'tree_choice' && (
        <div className="text-[10px] text-zinc-400 flex flex-wrap items-center justify-between gap-2 px-1">
          <span>
            Click <strong className="text-zinc-200">{maxSelections} Tier 1</strong> abilities above
            to choose your starting Focus powers. Connected Tier 2 branches highlight automatically.
          </span>
          <span
            className={`font-bold ${
              selectedNames.length === maxSelections ? 'text-emerald-300' : 'text-amber-300'
            }`}
          >
            {selectedNames.length} / {maxSelections} chosen
          </span>
        </div>
      )}

      {/* Selected / Inspected Node Details Panel */}
      {inspectedNode && (
        <div className="p-3 rounded-lg bg-zinc-900/90 border border-zinc-700/80 space-y-2 text-xs">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-bold text-zinc-100 text-sm">
                  {inspectedNode.displayName}
                </span>
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-zinc-950 border border-zinc-700 text-zinc-300">
                  Tier {inspectedNode.tier}
                </span>
                {inspectedNode.ability && (
                  <span className="text-[10px] text-sky-300 font-medium">
                    {formatAbilityCost(inspectedNode.ability)} ·{' '}
                    {formatActionTimingLabel(inspectedNode.ability.actionType)}
                  </span>
                )}
              </div>
              {inspectedNode.status === 'granted_by_type' && (
                <p className="text-[10px] text-sky-300 mt-0.5">
                  Already granted by your Type — automatically counts as owned for unlocking
                  connected branches!
                </p>
              )}
              {inspectedNode.status === 'locked_prereq' && (
                <p className="text-[10px] text-amber-300 mt-0.5">
                  Locked: requires owning at least one connected prerequisite first.
                </p>
              )}
              {inspectedNode.status === 'future_tier' && (
                <p className="text-[10px] text-zinc-400 mt-0.5">
                  Unlocks at Tier {inspectedNode.tier}
                  {inspectedNode.prereqMet
                    ? ' (prerequisite path already satisfied!)'
                    : ' (also requires a connected prerequisite)'}
                  .
                </p>
              )}
            </div>

            {mode !== 'view' && onToggleSelect && isNodeSelectable(inspectedNode) && (
              <button
                type="button"
                onClick={() => onToggleSelect(inspectedNode.name)}
                className={`px-2.5 py-1 rounded text-[11px] font-bold transition-colors ${
                  selectedKeySet.has(normalizeAbilityKey(inspectedNode.name))
                    ? 'bg-zinc-800 text-zinc-200 hover:bg-zinc-700 border border-zinc-600'
                    : 'bg-violet-600 text-white hover:bg-violet-500'
                }`}
              >
                {selectedKeySet.has(normalizeAbilityKey(inspectedNode.name))
                  ? 'Deselect'
                  : 'Select Ability'}
              </button>
            )}
          </div>

          {inspectedNode.ability ? (
            <p className="text-[11px] leading-relaxed text-zinc-300">
              {inspectedNode.ability.summary}
            </p>
          ) : (
            <p className="text-[11px] text-zinc-500 italic">
              Full ability description unavailable in catalog.
            </p>
          )}

          {/* Legacy alternatives descriptions */}
          {inspectedNode.alternatives.length > 0 && (
            <div className="pt-1.5 border-t border-zinc-800 space-y-1.5">
              <div className="text-[10px] uppercase tracking-wider text-amber-300 font-bold">
                Alternative Choice{inspectedNode.alternatives.length > 1 ? 's' : ''}
              </div>
              {inspectedNode.alternatives.map((altName) => {
                const altAb = crdPack
                  ? findAbilityByName(altName, focus.sourcePack, crdPack, csrdPack)
                  : undefined;
                return (
                  <div
                    key={altName}
                    className="p-2 rounded bg-zinc-950/70 border border-zinc-800 space-y-0.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1 text-[11px]">
                      <span className="font-bold text-amber-200">
                        {stripAbilityVersionSuffix(altName)}
                      </span>
                      {altAb && (
                        <span className="text-[9px] text-zinc-400">
                          {formatAbilityCost(altAb)} · {formatActionTimingLabel(altAb.actionType)}
                        </span>
                      )}
                    </div>
                    {altAb && (
                      <p className="text-[10px] leading-relaxed text-zinc-400">{altAb.summary}</p>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Prerequisite & Downstream Connections */}
          {(inspectedNode.prerequisites.length > 0 || inspectedNode.connectsTo.length > 0) && (
            <div className="pt-1.5 border-t border-zinc-800 flex flex-wrap gap-x-4 gap-y-1.5 text-[10px]">
              {inspectedNode.prerequisites.length > 0 && (
                <div className="flex flex-wrap items-center gap-1">
                  <span className="text-zinc-500 uppercase tracking-wider font-bold">
                    Requires any of:
                  </span>
                  {inspectedNode.prerequisites.map((reqName) => {
                    const reqNode = graph.nodesByName[reqName];
                    const reqOwned =
                      reqNode?.status === 'owned_focus' || reqNode?.status === 'granted_by_type';
                    return (
                      <button
                        key={reqName}
                        type="button"
                        onClick={() => setInspectedNodeName(reqName)}
                        className={`px-1.5 py-0.5 rounded border transition-colors ${
                          reqOwned
                            ? 'bg-violet-950/60 border-violet-600 text-violet-200'
                            : 'bg-zinc-950 border-zinc-700 text-zinc-300 hover:border-zinc-500'
                        }`}
                      >
                        {reqOwned ? '✓ ' : ''}
                        {stripAbilityVersionSuffix(reqName)}
                      </button>
                    );
                  })}
                </div>
              )}

              {inspectedNode.connectsTo.length > 0 && (
                <div className="flex flex-wrap items-center gap-1">
                  <span className="text-zinc-500 uppercase tracking-wider font-bold">
                    Connects to:
                  </span>
                  {inspectedNode.connectsTo.map((nextName) => (
                    <button
                      key={nextName}
                      type="button"
                      onClick={() => setInspectedNodeName(nextName)}
                      className="px-1.5 py-0.5 rounded border bg-zinc-950 border-zinc-700 text-zinc-300 hover:border-emerald-500/70 transition-colors"
                    >
                      {stripAbilityVersionSuffix(nextName)}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
