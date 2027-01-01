import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCoopActionLogEntry,
  buildTaskAssignedLogEntry,
  buildTaskCancelledLogEntry,
} from './gmTaskLogs';
import {
  PRESET_EASE_MODIFIERS,
  PRESET_GM_MODIFIERS,
  easeStepsToGmModifierSteps,
  formatEaseStepDelta,
  gmModifierToEaseSteps,
} from './cypherRules';
import type { GmTask } from '../types/cypher';

function makeTask(overrides: Partial<GmTask> = {}): GmTask {
  return {
    id: 'task_1',
    assignedPcId: 'pc_1',
    assignedPcName: 'Aria',
    description: 'Leap the chasm',
    taskType: 'action',
    stat: 'speed',
    baseDifficulty: 4,
    gmModifiers: [],
    revealTarget: true,
    isAreaAttack: false,
    isRetry: false,
    isLuckyShot: false,
    status: 'pending',
    coopActions: [],
    createdAt: '2027-01-01T12:00:00.000Z',
    ...overrides,
  };
}

describe('modifier sign convention helpers', () => {
  it('converts between stored GmModifier.steps and unified easeSteps without -0', () => {
    assert.equal(gmModifierToEaseSteps(2), -2);
    assert.equal(gmModifierToEaseSteps(-1), 1);
    assert.ok(Object.is(gmModifierToEaseSteps(0), 0));
    assert.equal(easeStepsToGmModifierSteps(-2), 2);
    assert.equal(easeStepsToGmModifierSteps(1), -1);
    assert.ok(Object.is(easeStepsToGmModifierSteps(0), 0));
  });

  it('formats unified step deltas clearly', () => {
    assert.equal(formatEaseStepDelta(0), '0');
    assert.equal(formatEaseStepDelta(2), '+2 ease');
    assert.equal(formatEaseStepDelta(-3), '−3 hinder');
  });

  it('keeps PRESET_EASE_MODIFIERS synchronized as exact negated PRESET_GM_MODIFIERS', () => {
    assert.equal(PRESET_EASE_MODIFIERS.length, PRESET_GM_MODIFIERS.length);
    for (let i = 0; i < PRESET_GM_MODIFIERS.length; i++) {
      assert.equal(PRESET_EASE_MODIFIERS[i].label, PRESET_GM_MODIFIERS[i].label);
      assert.equal(
        PRESET_EASE_MODIFIERS[i].easeSteps,
        gmModifierToEaseSteps(PRESET_GM_MODIFIERS[i].steps)
      );
    }
  });
});

describe('gmTaskLogs', () => {
  it('builds task_assigned log entry with unified modifier formatting and tags', () => {
    const entry = buildTaskAssignedLogEntry(
      makeTask({
        gmModifiers: [
          { id: 'm1', label: 'Dim light', steps: 1 },
          { id: 'm2', label: 'Higher ground', steps: -1 },
        ],
        isAreaAttack: true,
      })
    );
    assert.equal(entry.entryType, 'task_assigned');
    assert.equal(entry.characterId, 'pc_1');
    assert.match(entry.summary, /Diff 4 \(TN 12\)/);
    assert.match(entry.summary, /Dim light −1 hinder/);
    assert.match(entry.summary, /Higher ground \+1 ease/);
    assert.match(entry.summary, /Area/);
  });

  it('uses diegetic difficulty label without splitting formatted string when target is hidden', () => {
    const entry = buildTaskAssignedLogEntry(makeTask({ revealTarget: false }));
    assert.doesNotMatch(entry.summary, /TN 12/);
    assert.doesNotMatch(entry.summary, /—/);
  });

  it('builds cancelled and co-op action log entries', () => {
    const task = makeTask();
    const cancelled = buildTaskCancelledLogEntry(task, '2027-01-01T12:05:00.000Z');
    assert.equal(cancelled.entryType, 'task_cancelled');
    assert.equal(cancelled.summary, 'GM task cancelled.');

    const coop = buildCoopActionLogEntry(task, {
      id: 'coop_1',
      kind: 'help',
      actorPcId: 'pc_2',
      actorName: 'Bram',
      helperTrained: true,
      assetGrant: 2,
      timestamp: '2027-01-01T12:02:00.000Z',
    });
    assert.equal(coop.entryType, 'coop_action');
    assert.equal(coop.characterName, 'Bram');
    assert.match(coop.summary, /Helping Aria \(\+2 asset, trained\)/);
  });
});
