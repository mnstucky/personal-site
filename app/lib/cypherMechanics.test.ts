import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { rollArtifactDepletion } from './artifactDepletion';
import { createDefaultCypherCharacter } from './cypherDefaults';
import { extractAbilityMechanicsFromText } from './cypherMechanics';
import {
  applyPoolDamageOverflow,
  expireActiveEffectsForRecovery,
  getMaxAffordableEffort,
  normalizeCharacterRecord,
  rollArtifactDepletion as reexportedRollArtifactDepletion,
  toLegacyDbPayload,
} from './cypherRules';
import { isCharacterImpairedByWounds } from './cypherShared';
import { extractAbilityMechanicsFromText as reexportedExtractMechanics } from './sheetModifiers';
import { computeCharacterSheetModifiers } from './sheetModifiers';
import { getApplicableEnablerModifiers } from './enablerModifiers';
import type { ActiveEffect } from '../types/cypher';

describe('extractAbilityMechanicsFromText', () => {
  it('extracts single and combo wound slot additions while ignoring shield/enemy text', () => {
    assert.deepEqual(
      extractAbilityMechanicsFromText('Tough', 'You can take an additional minor wound.'),
      { addsWoundSlots: { minor: 1 } }
    );
    assert.deepEqual(
      extractAbilityMechanicsFromText(
        'Armored Body',
        'You can take an additional moderate wound and major wound.'
      ),
      { addsWoundSlots: { moderate: 1, major: 1 } }
    );
    assert.equal(
      extractAbilityMechanicsFromText(
        'Shield Ward',
        'When holding a shield, it can take one more moderate wound.'
      ),
      undefined
    );
  });

  it('extracts unconditional cypher limit, recovery replacement, and proficiencies', () => {
    const res = extractAbilityMechanicsFromText(
      'Veteran Explorer',
      'You can bear one additional cypher at a time. Your ten-minute recovery roll takes only one action. You are practiced with all weapons. You are practiced in light armor.'
    );
    assert.deepEqual(res, {
      addsCypherLimit: 1,
      replacesRecovery: {
        replaces: 'ten_minute',
        with: 'one_action',
        label: '1 Action',
      },
      grantsProficiency: ['light_weapon', 'medium_weapon', 'heavy_weapon', 'light_armor'],
    });
  });

  it('skips costed abilities for cypher limits, proficiencies, and passive weapon damage', () => {
    assert.equal(
      extractAbilityMechanicsFromText(
        'Temporary Boost',
        'You can bear two additional cyphers at a time. You are practiced with heavy weapons.',
        { cost: { amount: 2 } }
      ),
      undefined
    );
  });

  it('extracts unarmed, firearm, and Combat Prowess damage bonuses', () => {
    assert.deepEqual(
      extractAbilityMechanicsFromText('Iron Fist', 'Your unarmed attacks deal an additional 2 damage.'),
      { weaponDamageBonus: { value: 2, filterTraits: ['unarmed'] } }
    );
    assert.deepEqual(
      extractAbilityMechanicsFromText('Gunslinger', 'You deal an additional 1 damage with firearms.'),
      { weaponDamageBonus: { value: 1, filterTraits: ['gun'] } }
    );
    assert.deepEqual(
      extractAbilityMechanicsFromText('Combat Prowess', 'You deal an additional 1 damage.', {
        selectedChoice: 'Melee attacks',
      }),
      { weaponDamageBonus: { value: 1, filterTraits: ['melee'] } }
    );
    assert.deepEqual(
      extractAbilityMechanicsFromText('Combat Prowess', 'You deal an additional 1 damage.', {
        selectedChoice: 'Ranged attacks',
      }),
      { weaponDamageBonus: { value: 1, filterTraits: ['ranged', 'thrown', 'gun'] } }
    );
  });
});

describe('isCharacterImpairedByWounds', () => {
  it('activates at 1 major wound or 3 moderate wounds and stays false below threshold', () => {
    const base = createDefaultCypherCharacter();
    assert.equal(isCharacterImpairedByWounds(base), false);

    const twoMod = createDefaultCypherCharacter({
      wounds: {
        minor: { current: 3, max: 3 },
        moderate: { current: 2, max: 3 },
        major: { current: 0, max: 3 },
      },
    });
    assert.equal(isCharacterImpairedByWounds(twoMod), false);

    const threeMod = createDefaultCypherCharacter({
      wounds: {
        minor: { current: 0, max: 3 },
        moderate: { current: 3, max: 3 },
        major: { current: 0, max: 3 },
      },
    });
    assert.equal(isCharacterImpairedByWounds(threeMod), true);

    const oneMajor = createDefaultCypherCharacter({
      wounds: {
        minor: { current: 0, max: 3 },
        moderate: { current: 0, max: 3 },
        major: { current: 1, max: 3 },
      },
    });
    assert.equal(isCharacterImpairedByWounds(oneMajor), true);
  });

  it('keeps Tough As Nails and wounded_fury aligned at 3 moderate wounds', () => {
    const char = createDefaultCypherCharacter({
      wounds: {
        minor: { current: 0, max: 3 },
        moderate: { current: 3, max: 3 },
        major: { current: 0, max: 3 },
      },
      abilities: [
        {
          id: 'ab_tan',
          name: 'Tough As Nails',
          actionType: 'enabler',
          description:
            'When you are impaired or debilitated on the damage track, Might-based tasks and defense rolls you attempt are eased.',
        },
      ],
    });
    const sheetMods = computeCharacterSheetModifiers(char);
    assert.ok(sheetMods.defenses.block.sources.some((s) => s.sourceName === 'Tough As Nails'));

    const rollMods = getApplicableEnablerModifiers(
      char,
      {
        label: 'Force Door',
        kind: 'task',
        stat: 'might',
        isAttack: false,
      },
      sheetMods
    );
    assert.ok(rollMods.some((m) => m.abilityName === 'Tough As Nails' && m.defaultEnabled));
  });
});

describe('core cypherRules helpers', () => {
  it('applyPoolDamageOverflow handles pool-only, minor/moderate/major overflow, and death', () => {
    const char = createDefaultCypherCharacter();
    const noOverflow = applyPoolDamageOverflow(char.stats, char.wounds, 'might', 6);
    assert.equal(noOverflow.stats.might.currentPool, 4);
    assert.equal(noOverflow.overflowDamage, 0);
    assert.equal(noOverflow.woundSeverity, null);
    assert.equal(noOverflow.died, false);

    const minorOverflow = applyPoolDamageOverflow(noOverflow.stats, noOverflow.wounds, 'might', 7);
    assert.equal(minorOverflow.stats.might.currentPool, 0);
    assert.equal(minorOverflow.overflowDamage, 3);
    assert.equal(minorOverflow.woundSeverity, 'minor');
    assert.deepEqual(minorOverflow.appliedChain, ['minor']);

    const modOverflow = applyPoolDamageOverflow(char.stats, char.wounds, 'speed', 15);
    assert.equal(modOverflow.overflowDamage, 5);
    assert.equal(modOverflow.woundSeverity, 'moderate');
    assert.equal(modOverflow.wounds.moderate.current, 1);

    const majorOverflow = applyPoolDamageOverflow(char.stats, char.wounds, 'intellect', 19);
    assert.equal(majorOverflow.overflowDamage, 9);
    assert.equal(majorOverflow.woundSeverity, 'major');
    assert.equal(majorOverflow.wounds.major.current, 1);

    const nearDeath = createDefaultCypherCharacter({
      wounds: {
        minor: { current: 0, max: 3 },
        moderate: { current: 0, max: 3 },
        major: { current: 2, max: 3 },
      },
    });
    const fatal = applyPoolDamageOverflow(nearDeath.stats, nearDeath.wounds, 'might', 20);
    assert.equal(fatal.died, true);
  });

  it('expireActiveEffectsForRecovery expires only effects linked up to that recovery rank', () => {
    const effects: ActiveEffect[] = [
      { id: 'e1', name: 'Ten Min', duration: 'until_ten_minute_recovery', description: 'Test' },
      { id: 'e2', name: 'One Hour', duration: 'until_one_hour_recovery', description: 'Test' },
      { id: 'e3', name: 'Ten Hour', duration: 'until_ten_hour_recovery', description: 'Test' },
      { id: 'e4', name: 'Permanent', duration: 'permanent', description: 'Test' },
      { id: 'e5', name: 'One Round', duration: 'one_round', description: 'Test' },
    ];

    const oneAction = expireActiveEffectsForRecovery(effects, 'one_action');
    assert.equal(oneAction.expired.length, 0);
    assert.equal(oneAction.remaining.length, 5);

    const tenMin = expireActiveEffectsForRecovery(effects, 'ten_minute');
    assert.deepEqual(
      tenMin.expired.map((e) => e.id),
      ['e1']
    );

    const oneHour = expireActiveEffectsForRecovery(effects, 'one_hour');
    assert.deepEqual(
      oneHour.expired.map((e) => e.id),
      ['e1', 'e2']
    );

    const tenHour = expireActiveEffectsForRecovery(effects, 'ten_hour');
    assert.deepEqual(
      tenHour.expired.map((e) => e.id),
      ['e1', 'e2', 'e3']
    );
    assert.deepEqual(
      tenHour.remaining.map((e) => e.id),
      ['e4', 'e5']
    );
  });

  it('getMaxAffordableEffort accounts for pool, edge, ability cost, and maxEffort cap', () => {
    const char = createDefaultCypherCharacter({
      maxEffort: 3,
      stats: {
        might: { maxPool: 12, currentPool: 5, edge: 2 },
        speed: { maxPool: 12, currentPool: 10, edge: 0 },
        intellect: { maxPool: 12, currentPool: 4, edge: 0 },
      },
    });
    // Might pool 5, edge 2: lvl 1 = 3-2=1, lvl 2 = 5-2=3, lvl 3 = 7-2=5 -> 3
    assert.equal(getMaxAffordableEffort(char, 'might'), 3);
    // With ability cost 3: lvl 1 = 6-2=4, lvl 2 = 8-2=6 -> 1
    assert.equal(getMaxAffordableEffort(char, 'might', 3), 1);
    // Speed pool 10, edge 0: lvl 1 = 3, lvl 2 = 5, lvl 3 = 7 -> 3
    assert.equal(getMaxAffordableEffort(char, 'speed'), 3);
    // Intellect pool 4, edge 0, ability cost 2: lvl 1 = 5 -> 0
    assert.equal(getMaxAffordableEffort(char, 'intellect', 2), 0);
  });

  it('re-exports decomposed module functions identically and handles depletion smoke checks', () => {
    assert.equal(reexportedRollArtifactDepletion, rollArtifactDepletion);
    assert.equal(reexportedExtractMechanics, extractAbilityMechanicsFromText);
    assert.equal(typeof normalizeCharacterRecord, 'function');
    assert.equal(typeof toLegacyDbPayload, 'function');

    assert.equal(rollArtifactDepletion('—').parseable, false);
    assert.equal(rollArtifactDepletion('Automatic').depleted, true);
    assert.equal(rollArtifactDepletion('Automatic (if gate is formed)').parseable, false);

    const origRandom = Math.random;
    try {
      Math.random = () => 0; // roll 1
      const depleted = rollArtifactDepletion('1 in 1d10');
      assert.equal(depleted.roll, 1);
      assert.equal(depleted.depleted, true);

      const gmi = rollArtifactDepletion(
        '1 in 1d6 (instead of depleting, a roll of 1 means the user experiences a GM intrusion)'
      );
      assert.equal(gmi.depleted, false);
      assert.equal(gmi.gmIntrusion, true);
    } finally {
      Math.random = origRandom;
    }
  });
});
