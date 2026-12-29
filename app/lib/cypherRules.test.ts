import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { type GmTask, calculateTaskRoll } from '../types/cypher';
import {
  applyMinRollFloor,
  buildGmTaskPreset,
  computeInitiativeTotal,
  createDefaultCypherCharacter,
  isBaseDifficultyLocked,
} from './cypherRules';

describe('isBaseDifficultyLocked', () => {
  it('allows editing target number for player-initiated task, skill, defense, attack (custom), and custom rolls', () => {
    for (const kind of ['task', 'attack', 'defense', 'rally', 'depletion', 'custom'] as const) {
      assert.equal(
        isBaseDifficultyLocked({
          kind,
          hasGmTask: false,
          hasSelectedTarget: false,
        }),
        false,
        `expected kind="${kind}" without GM task or target to be unlocked`
      );
    }
  });

  it('locks target number when fulfilling a GM task request', () => {
    for (const kind of ['task', 'attack', 'defense', 'custom'] as const) {
      assert.equal(
        isBaseDifficultyLocked({
          kind,
          hasGmTask: true,
          hasSelectedTarget: false,
        }),
        true,
        `expected kind="${kind}" with GM task to be locked`
      );
    }
  });

  it('locks target number when an NPC or object target is selected', () => {
    assert.equal(
      isBaseDifficultyLocked({
        kind: 'attack',
        hasGmTask: false,
        hasSelectedTarget: true,
      }),
      true
    );
    assert.equal(
      isBaseDifficultyLocked({
        kind: 'task',
        hasGmTask: false,
        hasSelectedTarget: true,
      }),
      true
    );
  });

  it('locks target number for rule-mandated fixed difficulties (treatment and recovery)', () => {
    assert.equal(
      isBaseDifficultyLocked({
        kind: 'treatment',
        hasGmTask: false,
        hasSelectedTarget: false,
      }),
      true
    );
    assert.equal(
      isBaseDifficultyLocked({
        kind: 'recovery',
        hasGmTask: false,
        hasSelectedTarget: false,
      }),
      true
    );
  });
});

describe('Initiative roll rules & helpers', () => {
  it('computes signed Initiative convenience totals for eases, neutral, and hindrances', () => {
    assert.equal(computeInitiativeTotal(12, 2), 18);
    assert.equal(computeInitiativeTotal(12, 0), 12);
    assert.equal(computeInitiativeTotal(12, -1), 9);
    assert.equal(computeInitiativeTotal(4, -2), -2);
  });

  it('applies minimum roll floors and suppresses Natural 1 when floored', () => {
    const flooredNat1 = applyMinRollFloor(1, 9);
    assert.equal(flooredNat1.effectiveD20, 9);
    assert.equal(flooredNat1.floorApplied, true);

    const flooredLow = applyMinRollFloor(4, 15);
    assert.equal(flooredLow.effectiveD20, 15);
    assert.equal(flooredLow.floorApplied, true);

    const unfloored = applyMinRollFloor(17, 15);
    assert.equal(unfloored.effectiveD20, 17);
    assert.equal(unfloored.floorApplied, false);

    const noFloor = applyMinRollFloor(1, undefined);
    assert.equal(noFloor.effectiveD20, 1);
    assert.equal(noFloor.floorApplied, false);
  });

  it('honors assetCapOverride (e.g. Improved Initiative cypher 3-asset cap)', () => {
    const defaultCap = calculateTaskRoll({
      baseDifficulty: 5,
      skillSteps: 0,
      assetSteps: 3,
      effortLevels: 0,
      situationalSteps: 0,
      majorWounds: 0,
      abilityCost: 0,
      statEdge: 0,
    });
    assert.equal(defaultCap.netSteps, 2);
    assert.equal(defaultCap.finalDifficulty, 3);

    const cypherCap = calculateTaskRoll({
      baseDifficulty: 5,
      skillSteps: 0,
      assetSteps: 3,
      assetCapOverride: 3,
      effortLevels: 0,
      situationalSteps: 0,
      majorWounds: 0,
      abilityCost: 0,
      statEdge: 0,
    });
    assert.equal(cypherCap.netSteps, 3);
    assert.equal(cypherCap.finalDifficulty, 2);
  });

  it('marks buildGmTaskPreset with isInitiative: true and avoids duplicate Initiative prefix', () => {
    const pc = createDefaultCypherCharacter();
    const task: GmTask = {
      id: 'task_init_1',
      createdAt: new Date().toISOString(),
      status: 'pending',
      assignedPcId: pc.id,
      assignedPcName: pc.name,
      taskType: 'initiative',
      stat: 'speed',
      title: 'Ambush in the Alley',
      description: 'Roll to see who acts before the raiders.',
      baseDifficulty: 4,
      revealTarget: true,
      isAreaAttack: false,
      isRetry: false,
      isLuckyShot: false,
      gmModifiers: [],
      coopActions: [],
    };
    const preset = buildGmTaskPreset(task, pc);
    assert.equal(preset.isInitiative, true);
    assert.equal(preset.stat, 'speed');
    assert.equal(preset.label, 'Ambush in the Alley');

    const defaultTitleTask: GmTask = {
      ...task,
      title: undefined,
      description: 'Initiative',
    };
    const presetDefault = buildGmTaskPreset(defaultTitleTask, pc);
    assert.equal(presetDefault.isInitiative, true);
    assert.equal(presetDefault.label, 'Initiative');
  });
});
