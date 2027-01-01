import type { CoopAction, DiceRollLogEntry, GmTask } from '../types/cypher';
import {
  COOP_ACTION_LABELS,
  GM_TASK_TYPE_META,
  formatDefenseConsequence,
  formatEaseStepDelta,
  getDifficultyMeta,
  gmModifierToEaseSteps,
  makeId,
  taskTypeToRollKind,
} from './cypherRules';

export function buildTaskAssignedLogEntry(task: GmTask): DiceRollLogEntry {
  const cue = task.revealTarget
    ? `Diff ${task.baseDifficulty} (TN ${task.baseDifficulty * 3})`
    : getDifficultyMeta(task.baseDifficulty).label;
  const modText =
    task.gmModifiers.length > 0
      ? ` · Mods: ${task.gmModifiers
          .map((m) => `${m.label} ${formatEaseStepDelta(gmModifierToEaseSteps(m.steps))}`)
          .join(', ')}`
      : '';
  const label = task.title ?? GM_TASK_TYPE_META[task.taskType].label;
  const summaryPrefix =
    task.description && task.description !== label ? `${task.description} ` : '';
  const consequence = formatDefenseConsequence(task);
  const extraTags: string[] = [];
  if (task.isAreaAttack) extraTags.push('Area');
  if (task.defenseAutoHit) extraTags.push('Auto-hit');
  if (consequence) extraTags.push(`On fail: ${consequence}`);
  const extraText = extraTags.length > 0 ? ` · ${extraTags.join(' · ')}` : '';

  return {
    id: makeId('log'),
    timestamp: task.createdAt,
    entryType: 'task_assigned',
    taskId: task.id,
    characterId: task.assignedPcId,
    characterName: task.assignedPcName,
    kind: taskTypeToRollKind(task.taskType),
    taskType: task.taskType,
    stat: task.stat,
    label,
    description: task.description,
    revealTarget: task.revealTarget,
    baseDifficulty: task.baseDifficulty,
    isAreaAttack: task.isAreaAttack,
    summary: `${summaryPrefix}(${cue}${modText}${extraText})`,
  };
}

export function buildTaskAssignedLogEntries(tasks: GmTask[]): DiceRollLogEntry[] {
  return tasks.map(buildTaskAssignedLogEntry);
}

export function buildTaskCancelledLogEntry(
  task: GmTask,
  timestamp = new Date().toISOString()
): DiceRollLogEntry {
  return {
    id: makeId('log'),
    timestamp,
    entryType: 'task_cancelled',
    taskId: task.id,
    characterId: task.assignedPcId,
    characterName: task.assignedPcName,
    kind: 'task',
    label: task.title ?? GM_TASK_TYPE_META[task.taskType].label,
    summary: 'GM task cancelled.',
  };
}

export function buildCoopActionLogEntry(
  task: GmTask,
  action: CoopAction
): DiceRollLogEntry {
  const detail =
    action.kind === 'help'
      ? `Helping ${task.assignedPcName} (+${action.helperTrained ? 2 : action.assetGrant ?? 1} asset${action.helperTrained ? ', trained' : ''})`
      : `${COOP_ACTION_LABELS[action.kind].label} on ${task.assignedPcName}'s task`;

  return {
    id: makeId('log'),
    timestamp: action.timestamp,
    entryType: 'coop_action',
    taskId: task.id,
    characterId: action.actorPcId,
    characterName: action.actorName,
    kind: 'task',
    coopKind: action.kind,
    label: COOP_ACTION_LABELS[action.kind].label,
    summary: detail,
  };
}
