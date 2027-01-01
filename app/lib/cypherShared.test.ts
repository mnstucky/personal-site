import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_GM_TASKS_LIMIT,
  averageDiceFormula,
  extractSentences,
  getWeaponAttackMode,
  isCypherCharacterShape,
  isWeaponFirearm,
  normalizeAbilityKey,
  parseDiceFormula,
  parseSmallNumber,
  rollDiceFormula,
  stripAbilityVersionSuffix,
} from './cypherShared';
import type { WeaponItem } from '../types/cypher';

function makeWeapon(overrides: Partial<WeaponItem> = {}): WeaponItem {
  return {
    id: 'w1',
    name: 'Longsword',
    weight: 'medium',
    traits: ['melee', 'bladed'],
    baseDamage: 4,
    range: 'Immediate',
    equipped: true,
    quantity: 1,
    ...overrides,
  };
}

describe('cypherShared', () => {
  it('exposes the shared GM task limit constant', () => {
    assert.equal(MAX_GM_TASKS_LIMIT, 60);
  });

  it('parses small English number words and integers', () => {
    assert.equal(parseSmallNumber('a'), 1);
    assert.equal(parseSmallNumber('an'), 1);
    assert.equal(parseSmallNumber('one'), 1);
    assert.equal(parseSmallNumber('Ten'), 10);
    assert.equal(parseSmallNumber(' 4 '), 4);
    assert.equal(parseSmallNumber('unknown'), 0);
    assert.equal(parseSmallNumber(undefined), 0);
  });

  it('normalizes ability names by stripping bolt prefix and version suffix', () => {
    assert.equal(stripAbilityVersionSuffix(' ⚡ Shield Master-v2 '), 'Shield Master');
    assert.equal(normalizeAbilityKey('⚡ Shield Master-v2'), 'shield master');
    assert.equal(normalizeAbilityKey(undefined), '');
  });

  it('splits text into trimmed non-empty sentences', () => {
    assert.deepEqual(extractSentences('First sentence.  Second! Third?'), [
      'First sentence.',
      'Second!',
      'Third?',
    ]);
    assert.deepEqual(extractSentences(undefined), []);
  });

  it('classifies weapon attack mode including explosive weapons as ranged', () => {
    assert.equal(getWeaponAttackMode(makeWeapon()), 'melee');
    assert.equal(getWeaponAttackMode(makeWeapon({ traits: ['thrown'] })), 'ranged');
    assert.equal(getWeaponAttackMode(makeWeapon({ traits: ['gun'] })), 'ranged');
    assert.equal(getWeaponAttackMode(makeWeapon({ traits: ['explosive'] })), 'ranged');
  });

  it('identifies firearms by trait or weapon name', () => {
    assert.equal(isWeaponFirearm(makeWeapon({ name: 'Longsword' })), false);
    assert.equal(isWeaponFirearm(makeWeapon({ name: 'Heavy Blaster' })), true);
    assert.equal(
      isWeaponFirearm(makeWeapon({ name: 'Sidearm', traits: ['ranged', 'gun'] })),
      true
    );
  });

  it('parses, averages, and rolls fixed and dice formulas', () => {
    assert.deepEqual(parseDiceFormula('4'), { count: 0, sides: 0, bonus: 4 });
    assert.deepEqual(parseDiceFormula('2d6+3'), { count: 2, sides: 6, bonus: 3 });
    assert.equal(parseDiceFormula('invalid'), null);

    assert.equal(averageDiceFormula('5'), 5);
    assert.equal(averageDiceFormula('1d6'), 4);
    assert.equal(averageDiceFormula('1d6+2'), 6);
    assert.equal(averageDiceFormula(undefined), 1);

    assert.equal(rollDiceFormula('3'), 3);
    assert.equal(rollDiceFormula('2d6+1', () => 0), 3);
    assert.equal(rollDiceFormula('2d6+1', () => 0.999), 13);
    assert.equal(rollDiceFormula('bad'), 1);
  });

  it('guards 2026 character shape requiring stats and wounds objects', () => {
    assert.equal(isCypherCharacterShape(null), false);
    assert.equal(
      isCypherCharacterShape({ schemaVersion: 'og-crd-2026-v1', stats: {} }),
      false
    );
    assert.equal(
      isCypherCharacterShape({ schemaVersion: 'og-crd-2026-v1', stats: {}, wounds: {} }),
      true
    );
  });
});
