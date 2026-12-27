import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { isBaseDifficultyLocked } from './cypherRules';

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
