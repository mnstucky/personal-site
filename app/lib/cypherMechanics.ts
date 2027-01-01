import type {
  AbilityMechanics,
  ProficiencyCategory,
  WoundSeverity,
} from '../types/cypher';
import {
  extractSentences,
  normalizeAbilityKey,
  parseSmallNumber,
} from './cypherShared';

/**
 * True if a text describes a temporary transformation/activation rather than a permanent passive bonus
 * (e.g. "When you use Beast Form...", "When you use Enlarge...", "While huge...", "While driving...").
 */
export function isTemporaryFormOrConditionalPoolSentence(sentence: string): boolean {
  return /\b(?:when\s+you\s+use\s+(?:beast\s+form|animal\s+shape|enlarge|wooden\s+body)|when\s+using\s+beast\s+form|your\s+(?:beast|animal)\s+form\s+gains|in\s+this\s+(?:new|larger)\s+form|while\s+(?:in\s+(?:beast\s+form|this\s+(?:state|form|larger\s+form))|bigger|huge|gargantuan|colossal|driving|on\s+a\s+starcraft|flying)|for\s+(?:one\s+hour|ten\s+minutes|one\s+minute)|temporary\s+points|until\s+you\s+(?:use|take)\s+a|when\s+you\s+succeed|when\s+you\s+awaken|immediately\s+recover|recover\s+\d*d\d+|regain\s+\d+\s+point|can't\s+use\s+this\s+ability\s+again\s+until)\b/i.test(
    sentence
  );
}

function extractPassiveUnarmedDamageBonus(text: string): number {
  const sentences = extractSentences(text).filter(
    (s) =>
      !isTemporaryFormOrConditionalPoolSentence(s) &&
      !/\b(?:while\s+shrouded|while\s+huge|if\s+you\s+are|when\s+you\s+use)\b/i.test(s)
  );
  const joined = sentences.join(' ');
  const m1 = joined.match(
    /\bunarmed\s+attacks?(?:\s*\([^)]*\))?\s+(?:deal|inflict)\s+(?:an\s+)?(?:additional|extra)\s+(\d+)\s+(?:points?\s+of\s+)?damage\b/i
  );
  if (m1) return parseInt(m1[1], 10);

  const m2 = joined.match(
    /\byou\s+(?:deal|inflict)\s+(?:an\s+)?(?:additional|extra)\s+(\d+)\s+(?:points?\s+of\s+)?damage\s+with\s+unarmed\s+attacks?\b/i
  );
  if (m2) return parseInt(m2[1], 10);

  return 0;
}

/**
 * Extracts structured `AbilityMechanics` from ability prose so both catalog sync
 * and runtime sheet computation share one canonical extractor.
 */
export function extractAbilityMechanicsFromText(
  name: string,
  description: string,
  options?: { cost?: { amount: number }; selectedChoice?: string }
): AbilityMechanics | undefined {
  const text = (description ?? '').trim();
  if (!text) return undefined;

  const hasCost = (options?.cost?.amount ?? 0) > 0;
  const mechanics: AbilityMechanics = {};
  let hasAny = false;

  // 1. Wound slot additions (e.g. Tough, Stone Body, Resilience, Armored Body)
  const addsWoundSlots: Partial<Record<WoundSeverity, number>> = {};
  for (const sentence of extractSentences(text)) {
    if (
      /\b(?:shield|it\s+can\s+take|take\s+the\s+hit|if\s+they\s+hit)\b/i.test(sentence) ||
      /\b(?:deal|inflict)s?\s+(?:an?\s+)?(?:additional|extra|\d+)\s+(?:minor|moderate|major)\s+wounds?\b/i.test(
        sentence
      )
    ) {
      continue;
    }

    const comboMatch = sentence.match(
      /\byou\s+can\s+take\s+(?:an?\s+additional|(one|two|three|\d+)\s+more)\s+(minor|moderate|major)\s+wounds?\s+and\s+(?:(?:an?\s+additional|(one|two|three|\d+)\s+more)\s+)?(minor|moderate|major)\s+wounds?\b/i
    );
    if (comboMatch) {
      const c1 = comboMatch[1] ? parseSmallNumber(comboMatch[1]) : 1;
      const s1 = comboMatch[2].toLowerCase() as WoundSeverity;
      const c2 = comboMatch[3] ? parseSmallNumber(comboMatch[3]) : 1;
      const s2 = comboMatch[4].toLowerCase() as WoundSeverity;
      addsWoundSlots[s1] = (addsWoundSlots[s1] ?? 0) + c1;
      addsWoundSlots[s2] = (addsWoundSlots[s2] ?? 0) + c2;
      continue;
    }

    const singleMatch = sentence.match(
      /\byou\s+can\s+take\s+(?:an?\s+(?:additional|extra)|(one|two|three|\d+)\s+(?:additional|more|extra))\s+(minor|moderate|major)\s+wounds?\b/i
    );
    if (singleMatch) {
      const count = singleMatch[1] ? parseSmallNumber(singleMatch[1]) : 1;
      const sev = singleMatch[2].toLowerCase() as WoundSeverity;
      if (count > 0) {
        addsWoundSlots[sev] = (addsWoundSlots[sev] ?? 0) + count;
      }
    }
  }
  if (Object.keys(addsWoundSlots).length > 0) {
    mechanics.addsWoundSlots = addsWoundSlots;
    hasAny = true;
  }

  // 2. Unconditional Cypher limit additions
  if (!hasCost) {
    const addCypherMatch = text.match(
      /\byou\s+can\s+bear\s+(one|two|three|\d+)\s+additional\s+cyphers?(?:\s+or\s+power\s+boost\s+cyphers?)?\s+at\s+a\s+time\b(?!\s+as\s+long\s+as)/i
    );
    if (addCypherMatch) {
      const n = parseSmallNumber(addCypherMatch[1]);
      if (n > 0) {
        mechanics.addsCypherLimit = n;
        hasAny = true;
      }
    }
  }

  // 3. Recovery slot replacement (e.g. Push on Through, Totally Chill, Rapid Recovery)
  if (
    /\binstead\s+of\s+a\s+ten-minute\s+recovery,\s+you\s+have\s+a\s+second\s+one-action\s+recovery\b/i.test(
      text
    )
  ) {
    mechanics.replacesRecovery = {
      replaces: 'ten_minute',
      with: 'one_action',
      label: '1 Action',
    };
    hasAny = true;
  } else if (
    /\byour\s+ten-minute\s+recovery(?:\s+roll)?\s+takes\s+(?:you\s+)?only\s+one\s+(?:action|round)\b/i.test(
      text
    )
  ) {
    mechanics.replacesRecovery = {
      replaces: 'ten_minute',
      with: 'one_action',
      label: '1 Action',
    };
    hasAny = true;
  }

  // 4. Proficiencies granted
  if (!hasCost) {
    const profs = new Set<ProficiencyCategory>();
    if (
      /\bpracticed\s+with\s+(?:all\s+weapons|light,\s+medium,\s+and\s+heavy\s+weapons)\b/i.test(text) ||
      /\bfreely\s+use\s+all\s+weapons\b/i.test(text)
    ) {
      profs.add('light_weapon');
      profs.add('medium_weapon');
      profs.add('heavy_weapon');
    } else {
      if (/\b(?:practiced\s+with|freely\s+use)\s+light\s+weapons?\b/i.test(text)) {
        profs.add('light_weapon');
      }
      if (/\b(?:practiced\s+with|freely\s+use)\s+medium\s+weapons?\b/i.test(text)) {
        profs.add('medium_weapon');
      }
      if (/\b(?:practiced\s+with|freely\s+use)\s+heavy\s+weapons?\b/i.test(text)) {
        profs.add('heavy_weapon');
      }
    }
    if (/\bpracticed\s+in\s+light\s+armor\b/i.test(text)) {
      profs.add('light_armor');
    } else if (/\b(?:practiced\s+in\s+armor|freely\s+use\s+(?:all\s+)?armor)\b/i.test(text)) {
      profs.add('light_armor');
      profs.add('medium_armor');
      profs.add('heavy_armor');
    }
    if (/\bfreely\s+use\s+(?:the\s+|a\s+)?shields?\b/i.test(text)) {
      profs.add('shield');
    }
    if (profs.size > 0) {
      mechanics.grantsProficiency = [...profs];
      hasAny = true;
    }
  }

  // 5. Passive unconditional weapon/unarmed damage bonuses (0 cost, no conditional trigger)
  if (!hasCost) {
    const unarmedDmg = extractPassiveUnarmedDamageBonus(text);
    if (unarmedDmg > 0) {
      mechanics.weaponDamageBonus = { value: unarmedDmg, filterTraits: ['unarmed'] };
      hasAny = true;
    } else {
      const firearmDmg = text.match(
        /\byou\s+(?:inflict|deal)\s+(?:an\s+)?(?:additional|extra)\s+(\d+)\s+(?:points?\s+of\s+)?damage\s+with\s+(?:firearms?|guns?)\b/i
      );
      if (firearmDmg) {
        const val = parseInt(firearmDmg[1], 10);
        if (val > 0 && val <= 10) {
          mechanics.weaponDamageBonus = { value: val, filterTraits: ['gun'] };
          hasAny = true;
        }
      } else if (
        normalizeAbilityKey(name) === 'combat prowess' &&
        options?.selectedChoice?.trim()
      ) {
        const choice = options.selectedChoice.toLowerCase();
        const dmgMatch = text.match(/\b(?:additional|extra)\s+(\d+)\s+(?:points?\s+of\s+)?damage\b/i);
        const val = dmgMatch ? parseInt(dmgMatch[1], 10) : 1;
        if (choice.includes('melee') && !choice.includes('ranged')) {
          mechanics.weaponDamageBonus = { value: val, filterTraits: ['melee'] };
          hasAny = true;
        } else if (choice.includes('ranged') && !choice.includes('melee')) {
          mechanics.weaponDamageBonus = { value: val, filterTraits: ['ranged', 'thrown', 'gun'] };
          hasAny = true;
        }
      }
    }
  }

  return hasAny ? mechanics : undefined;
}
