#!/usr/bin/env node
/**
 * Syncs prebuilt Cypher System character creation options from the official
 * open-licensed reference documents:
 *   - OG-CRD (2026 edition):  https://github.com/callmepartario/og-crd
 *   - OG-CSRD (2015–2025):    https://github.com/callmepartario/og-csrd
 *
 * Outputs normalized, 2026-first JSON catalogs into app/data/cypherCatalog/.
 *
 * Usage:
 *   npm run sync:catalog
 *   node scripts/sync-cypher-catalog.mjs --crd /path/to/og-crd.js --csrd /path/to/og-csrd.html
 */

import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const OG_CRD_URL = 'https://raw.githubusercontent.com/callmepartario/og-crd/main/js/og-crd.js';
const OG_CSRD_URL = 'https://raw.githubusercontent.com/callmepartario/og-csrd/main/index.html';
const OUT_DIR = path.resolve(process.cwd(), 'app/data/cypherCatalog');

const ENTITY_MAP = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  mdash: '—',
  ndash: '–',
  hellip: '…',
  mldr: '…',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  minus: '−',
  times: '×',
  dagger: '†',
  ddagger: '‡',
  copy: '©',
  deg: '°',
  frac12: '½',
  frac14: '¼',
  frac34: '¾',
};

function decodeEntities(str) {
  return String(str)
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&([a-zA-Z0-9]+);/g, (m, name) => (name in ENTITY_MAP ? ENTITY_MAP[name] : m));
}

function cleanText(raw) {
  if (raw == null) return '';
  let s = String(raw);
  // Fix occasional malformed upstream anchor fragment in OG-CRD like:
  // "for a #low-power-manifest-cypherslow-power cypher</a>"
  s = s.replace(/#[a-z0-9-]+(?=(?:low|medium|advanced)-power)/gi, '');
  // Preserve paragraph / list breaks lightly as spaces before stripping tags
  s = s.replace(/<br\s*\/?>/gi, ' ');
  s = s.replace(/<\/(?:p|li|tr|div)>/gi, ' ');
  s = s.replace(/<[^>]+>/g, '');
  s = decodeEntities(s);
  s = s.replace(/\s+/g, ' ').trim();
  // Clean spaces before punctuation
  s = s.replace(/\s+([,.;:!?])/g, '$1');
  return s;
}

function slugify(name) {
  return cleanText(name)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function cleanRef(ref) {
  if (!ref) return [];
  const norm = (r) => cleanText(r).replace(/[,;:\s]+$/, '');
  if (Array.isArray(ref)) return ref.map(norm).filter(Boolean);
  const t = norm(ref);
  return t ? [t] : [];
}

function normalizeStats(raw) {
  const s = cleanText(raw).toLowerCase();
  if (!s) return [];
  const matches = [...s.matchAll(/\b(might|speed|intellect)\b/g)].map((m) => m[1]);
  return [...new Set(matches)];
}

function parseAbilityActionTiming(effectsText, explicitAction) {
  const joined = `${explicitAction ?? ''} ${effectsText}`.trim();
  const tail = effectsText.slice(-200);

  // Strip trailing "At tier N: ..." scaling clauses before inspecting the concluding timing sentence
  const beforeTierScaling = effectsText
    .replace(/\s*At\s+tier\s+\d+\s*:[\s\S]*$/i, '')
    .trim();
  const sentences = beforeTierScaling
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const lastSentence = (sentences[sentences.length - 1] ?? '').replace(/\.$/, '').trim();

  // Check explicit concluding action-type declarations first
  if (explicitAction) {
    if (/\bFirst action\b/i.test(explicitAction)) {
      return { actionType: 'first_action', actionText: 'First action' };
    }
    if (/\bLast action\b/i.test(explicitAction)) {
      return { actionType: 'last_action', actionText: 'Last action' };
    }
  }
  if (/^enabler$/i.test(lastSentence)) {
    return { actionType: 'enabler', actionText: 'Enabler' };
  }
  if (/^last action$/i.test(lastSentence)) {
    return { actionType: 'last_action', actionText: 'Last action' };
  }
  if (/^first action$/i.test(lastSentence)) {
    return { actionType: 'first_action', actionText: 'First action' };
  }
  if (/^reaction$/i.test(lastSentence)) {
    return { actionType: 'reaction', actionText: 'Reaction' };
  }
  // Mixed / multi-mode timing declarations (preserve exact text for players)
  if (/^last action\b/i.test(lastSentence)) {
    return { actionType: 'last_action', actionText: cleanText(lastSentence) };
  }
  if (/^first action\b/i.test(lastSentence)) {
    return { actionType: 'first_action', actionText: cleanText(lastSentence) };
  }
  if (/^action\s+(?:or|to\s+[^;]+;)\s*last action\b/i.test(lastSentence) || /^action;\s*last action\b/i.test(lastSentence)) {
    return { actionType: 'last_action', actionText: cleanText(lastSentence) };
  }
  if (/^action\s+or\s+enabler$/i.test(lastSentence)) {
    return { actionType: 'action', actionText: 'Action or enabler' };
  }
  if (/^enabler\b[^.]*;\s*action\b/i.test(lastSentence)) {
    return { actionType: 'action', actionText: cleanText(lastSentence) };
  }
  if (/^action;\s*enabler\b/i.test(lastSentence)) {
    return { actionType: 'action', actionText: cleanText(lastSentence) };
  }
  if (/^action\s+to\s+initiate\b/i.test(lastSentence)) {
    return { actionType: 'action', actionText: cleanText(lastSentence) };
  }
  if (/^one\s+or\s+more\s+actions?\s+to\s+initiate\b/i.test(lastSentence)) {
    return { actionType: 'action', actionText: cleanText(lastSentence) };
  }
  if (/^action$/i.test(lastSentence)) {
    return { actionType: 'action', actionText: 'Action' };
  }
  if (
    /^(?:action\s+to\s+initiate;\s*)?(?:one|two|three|five|ten|fifteen|thirty|\d+)\s+(?:minutes?|hours?|days?)\s+to\s+(?:initiate|activate|complete|perform|cast|prepare|build|brew|explore)\b/i.test(
      lastSentence
    )
  ) {
    return { actionType: 'extended', actionText: cleanText(lastSentence) };
  }
  if (/^(?:ten-hour|one-hour|ten-minute)\s+recovery\s+to\s+initiate\b/i.test(lastSentence)) {
    return { actionType: 'extended', actionText: cleanText(lastSentence) };
  }
  if (/^part of (?:the |your )?action$/i.test(lastSentence)) {
    return { actionType: 'part_of_action', actionText: 'Part of action' };
  }

  // Fallback heuristics for abilities whose timing sits mid-paragraph
  if (
    /\b(?:one|two|three|five|ten|fifteen|thirty|\d+)\s+(?:minutes?|hours?|days?)\s+to\s+(?:initiate|activate|complete|perform|cast|prepare|build|brew|explore)\b/i.test(
      tail
    )
  ) {
    const m = tail.match(
      /\b(?:action\s+to\s+initiate;\s*)?(?:one|two|three|five|ten|fifteen|thirty|\d+)\s+(?:minutes?|hours?|days?)\s+to\s+(?:initiate|activate|complete|perform|cast|prepare|build|brew|explore)\b/i
    );
    return { actionType: 'extended', actionText: m ? cleanText(m[0]) : 'Extended' };
  }
  if (/\b(?:ten-hour|one-hour|ten-minute)\s+recovery\s+to\s+initiate\b/i.test(tail)) {
    const m = tail.match(/\b(?:ten-hour|one-hour|ten-minute)\s+recovery\s+to\s+initiate\b/i);
    return { actionType: 'extended', actionText: m ? cleanText(m[0]) : 'Extended' };
  }
  if (/\bAction to initiate\b/i.test(tail)) {
    return { actionType: 'action', actionText: 'Action to initiate' };
  }
  if (/\bOne\s+or\s+more\s+actions?\s+to\s+initiate\b/i.test(tail)) {
    return { actionType: 'action', actionText: 'One or more actions to initiate' };
  }
  if (/\bReaction\b/i.test(tail)) {
    return { actionType: 'reaction', actionText: 'Reaction' };
  }
  if (/\bAction\b/i.test(tail) && /\bEnabler\b/i.test(tail)) {
    return { actionType: 'action', actionText: 'Action / Enabler' };
  }
  if (/\bEnabler\b/i.test(tail)) {
    return { actionType: 'enabler', actionText: 'Enabler' };
  }
  if (/\bFirst action\b/i.test(tail)) {
    return { actionType: 'first_action', actionText: 'First action' };
  }
  if (/\bLast action\b/i.test(tail)) {
    return { actionType: 'last_action', actionText: 'Last action' };
  }
  // Ignore "one action" / "only one action" when describing recovery speed (e.g. Totally Chill)
  const tailNoRecoveryAction = tail.replace(/\bonly\s+one\s+action\b|\bone\s+action\b/gi, '');
  if (/\bAction\b/i.test(tailNoRecoveryAction)) {
    return { actionType: 'action', actionText: 'Action' };
  }
  if (/\bPart of (?:the |your )?action\b/i.test(joined)) {
    return { actionType: 'part_of_action', actionText: 'Part of action' };
  }
  const joinedNoRecoveryAction = joined.replace(/\bonly\s+one\s+action\b|\bone\s+action\b/gi, '');
  if (/\bAction\b/i.test(joinedNoRecoveryAction) && !/\bEnabler\b/i.test(joined)) {
    return { actionType: 'action', actionText: 'Action' };
  }
  return { actionType: 'passive', actionText: undefined };
}

function detectLegacyConversionNotes(text, context = 'ability') {
  const notes = [];
  const lower = text.toLowerCase();

  if (/damage track|impaired|debilitated|hale/.test(lower)) {
    notes.push(
      'References 2015–2025 Damage Track (Hale/Impaired/Debilitated). Under 2026 rules, track damage via Wounds (Minor / Moderate / Major); treat "move down 1 step on damage track" as 1 moderate wound (GM override available).'
    );
  }
  if (/speed defense/.test(lower)) {
    notes.push('Maps "Speed defense" to Dodge (Speed) under 2026 rules.');
  }
  if (/\+\d+\s+to\s+armor\b|\bpoint[s]?\s+of\s+armor\b|\bgain\s+\d+\s+armor\b|\barmor\s+bonus\b/.test(lower)) {
    notes.push(
      'References flat legacy Armor points. Under 2026 rules, convert Armor bonuses to Block (Might) ease or Armor proficiency (GM override available).'
    );
  }
  if (/practiced in armor|trained without armor|mastery in armor/.test(lower)) {
    notes.push('Maps legacy armor practice to 2026 "Freely use" armor proficiencies.');
  }
  if (/practiced with (?:all|medium|heavy|light) weapons/.test(lower)) {
    notes.push('Maps legacy weapon practice to 2026 "Freely use" weapon proficiencies.');
  }
  if (/skill with attacks|skill with defense|attacking|defending/.test(lower) && context === 'ability') {
    notes.push('Combat skill training may be tier-restricted under 2026 rules (Tier 2 Trained / Tier 4 Specialized unless bypassed by ability/GM).');
  }
  if (/1[–-]action|one[- ]action|ten[- ]minute|one[- ]hour|ten[- ]hour/.test(lower) && /recovery roll/.test(lower)) {
    // Recovery rolls exist identically in 2026; only note if phrasing mentions Pool-as-health
    if (/pool(?:s)? (?:are|is) 0/.test(lower)) {
      notes.push('In 2026 rules, 0 Pool does not directly kill you—death occurs when Major Wounds fill.');
    }
  }
  return [...new Set(notes)];
}

function parseDescriptorPoolBonusCrd(poolRaw) {
  const s = cleanText(poolRaw);
  const lower = s.toLowerCase();
  const hasM = lower.includes('might');
  const hasS = lower.includes('speed');
  const hasI = lower.includes('intellect');
  const stats = [];
  if (hasM) stats.push('might');
  if (hasS) stats.push('speed');
  if (hasI) stats.push('intellect');
  if (stats.length === 1) {
    return { kind: 'single', amount: 2, stats };
  }
  if (stats.length > 1) {
    return { kind: 'choice', amount: 2, stats };
  }
  return { kind: 'none' };
}

function extractTextBlocks(raw) {
  if (!raw) return [];
  if (Array.isArray(raw)) {
    return raw
      .flatMap((entry) => (Array.isArray(entry) ? extractTextBlocks(entry) : [cleanText(entry)]))
      .filter(Boolean);
  }
  const t = cleanText(raw);
  return t ? [t] : [];
}

function buildOgCrdCatalog(jsSource) {
  const cutoffMatch = jsSource.match(/^(?:function\s+|\$\()/m);
  const dataPart = cutoffMatch ? jsSource.slice(0, cutoffMatch.index) : jsSource;

  const ctx = { localStorage: { getItem: () => null }, window: {}, document: {} };
  vm.createContext(ctx);
  vm.runInContext(
    `${dataPart}\nthis._export = { version, updated, skillList, descriptorList, speciesList, typeList, focusList, abilityList, cypherList, genreList, powershiftList, playerintrusionList, gmintrusionList, minoreffectsList, majoreffectsList, specialdamageList, modificationList, resourceList, characteristicList, tableList, glossaryList, differenceList, arcideasList };`,
    ctx
  );

  const raw = ctx._export;

  const skills = raw.skillList.map((s) => ({
    id: `crd_skill_${slugify(s.name)}`,
    sourcePack: 'crd_2026',
    slug: slugify(s.name),
    name: cleanText(s.name),
    description: cleanText(s.description),
    combat: Boolean(s.combat),
    tierRestricted: Boolean(s.tierrestricted),
    ...(s.sidebar ? { sidebar: cleanText(s.sidebar) } : {}),
    ref: cleanRef(s.ref),
  }));

  const descriptors = raw.descriptorList.map((d) => ({
    id: `crd_desc_${slugify(d.name)}`,
    sourcePack: 'crd_2026',
    slug: slugify(d.name),
    name: cleanText(d.name),
    description: cleanText(d.description),
    poolBonus: parseDescriptorPoolBonusCrd(d.pool),
    skillChoices: Array.isArray(d.skills) ? d.skills.map(cleanText).filter(Boolean) : [],
    ref: cleanRef(d.ref),
  }));

  const species = raw.speciesList.map((sp) => {
    const summaryParts = [
      ...(sp.summarybrief ? [cleanText(sp.summarybrief)] : []),
      ...extractTextBlocks(sp.summary),
    ];
    // Deduplicate when summarybrief is already the first sentence of summary
    const summary =
      summaryParts.length > 1 && summaryParts[1].startsWith(summaryParts[0].slice(0, 40))
        ? summaryParts.slice(1).join(' ')
        : summaryParts.join(' ');
    return {
      id: `crd_species_${slugify(sp.name)}`,
      sourcePack: 'crd_2026',
      slug: slugify(sp.name),
      name: cleanText(sp.name),
      genres: Array.isArray(sp.genres) ? sp.genres.map(cleanText).filter(Boolean) : [],
      summary,
      ...(sp.skill ? { skill: cleanText(sp.skill) } : {}),
      ...(sp.skillqualifier ? { skillQualifier: cleanText(sp.skillqualifier) } : {}),
      ...(Array.isArray(sp.skillchoice)
        ? { skillChoice: sp.skillchoice.map(cleanText).filter(Boolean) }
        : {}),
      ...(sp.resistance ? { resistance: cleanText(sp.resistance) } : {}),
      ...(sp.damage ? { damage: cleanText(sp.damage) } : {}),
      ...(sp.nogmi ? { noGmiDefense: cleanText(sp.nogmi) } : {}),
      ...(sp.woundsminor ? { extraMinorWounds: Number(sp.woundsminor) } : {}),
      benefits: extractTextBlocks(sp.benefits),
      ...(sp.sidebar ? { sidebar: extractTextBlocks(sp.sidebar).join(' ') } : {}),
      ref: cleanRef(sp.ref),
    };
  });

  const types = raw.typeList.map((t) => {
    const proficiencies = ['light_weapon'];
    if (t.weaponsmedium) proficiencies.push('medium_weapon');
    if (t.weaponsheavy) proficiencies.push('heavy_weapon');
    if (t.armorlight) proficiencies.push('light_armor');
    if (t.armormedium) proficiencies.push('medium_armor');
    if (t.armorheavy) proficiencies.push('heavy_armor');

    const intellectBonus = Number(t.intellect ?? t.initellect ?? 0);
    const edgeVal = Number(t.edge ?? 0);
    const startingWeaponCount =
      typeof t.equipmentweapon === 'number' && t.equipmentweapon > 0
        ? t.equipmentweapon
        : undefined;

    return {
      id: `crd_type_${slugify(t.name)}`,
      sourcePack: 'crd_2026',
      slug: slugify(t.name),
      name: cleanText(t.name),
      genres: Array.isArray(t.genres) ? t.genres.map(cleanText).filter(Boolean) : [],
      summary: cleanText(t.summary || t.summarybrief),
      backgrounds: Array.isArray(t.backgrounds) ? t.backgrounds.map(cleanText).filter(Boolean) : [],
      progressionMode: 'auto_scale',
      basePools: {
        might: Number(t.might ?? 0),
        speed: Number(t.speed ?? 0),
        intellect: intellectBonus,
      },
      bonusPoolPoints: 6,
      edge: {
        might: 0,
        speed: 0,
        intellect: 0,
        ...(edgeVal > 0 ? { choiceAmount: edgeVal, choiceBetween: ['might', 'speed', 'intellect'] } : {}),
      },
      woundsBonus: {
        minor: Number(t.woundsminor ?? 0),
        moderate: Number(t.woundsmoderate ?? 0),
      },
      proficiencies,
      ...(Array.isArray(t.weaponscustom) && t.weaponscustom.length > 0
        ? { customWeapons: t.weaponscustom.map(cleanText).filter(Boolean) }
        : {}),
      ...(startingWeaponCount ? { startingWeaponCount } : {}),
      cypherLimit: 2,
      ...(t.rank ? { superheroRank: Number(t.rank) } : {}),
      ...(t.powershifts ? { powerShifts: Number(t.powershifts) } : {}),
      startingAbilities: Array.isArray(t.abilities) ? t.abilities.map(cleanText).filter(Boolean) : [],
      equipment: extractTextBlocks(t.equipment),
      ...(t.sidebar ? { sidebar: extractTextBlocks(t.sidebar).join(' ') } : {}),
      ref: cleanRef(t.ref),
    };
  });

  const crdFocusReqFixes = {
    'commands mental powers': { 'Mind Reding': 'Mind Reading' },
    'speaks for the land': { 'Seeds of Fury': 'Seeds of Fury-v2' },
  };
  const foci = raw.focusList.map((f) => {
    const focusName = cleanText(f.name);
    const reqFixes = crdFocusReqFixes[focusName.toLowerCase()] ?? {};
    const tiers = (Array.isArray(f.abilities) ? f.abilities : []).map((tierArr, idx) => ({
      tier: idx + 1,
      abilities: (Array.isArray(tierArr) ? tierArr : []).map((ab) => {
        const reqs = Array.isArray(ab.req)
          ? ab.req
              .map(cleanText)
              .filter(Boolean)
              .map((r) => reqFixes[r] ?? r)
          : [];
        return {
          name: cleanText(ab.name),
          ...(reqs.length > 0 ? { req: reqs } : {}),
        };
      }),
    }));
    const gmIntrusions = extractTextBlocks(f.gmintrusions);

    return {
      id: `crd_focus_${slugify(f.name)}`,
      sourcePack: 'crd_2026',
      slug: slugify(f.name),
      name: focusName,
      genres: (Array.isArray(f.genres) ? f.genres : []).map((g) => ({
        name: cleanText(g.name),
        ...(g.theme ? { theme: cleanText(g.theme) } : {}),
      })),
      summary: extractTextBlocks(f.summary).join(' '),
      progressionMode: 'tree_choice',
      equipment: extractTextBlocks(f.equipment),
      ...(gmIntrusions.length > 0 ? { gmIntrusions } : {}),
      tiers,
      ref: cleanRef(f.ref),
    };
  });

  const abilities = raw.abilityList.map((a) => {
    const effects = extractTextBlocks(a.effects);
    const fullText = effects.join(' ');
    const { actionType, actionText } = parseAbilityActionTiming(fullText);
    const poolRaw = cleanText(a.pool ?? a.stat ?? '');
    const costPools = normalizeStats(poolRaw);
    const costPool = costPools[0];

    let costNum;
    let costLabel;
    let isVariableCost = Boolean(a.plus);
    if (typeof a.cost === 'number') {
      costNum = a.cost;
    } else if (typeof a.cost === 'string') {
      const trimmedCost = cleanText(a.cost);
      if (/^\d+$/.test(trimmedCost)) {
        costNum = parseInt(trimmedCost, 10);
      } else if (/variable/i.test(trimmedCost)) {
        costLabel = 'variable';
        isVariableCost = true;
      } else if (trimmedCost) {
        costLabel = trimmedCost;
      }
    } else if (poolRaw) {
      // Upstream quirk (e.g. Gut Ripper: pool="1 Speed" with missing cost field)
      const embeddedCostMatch = poolRaw.match(/^(\d+)(\+)?\s+/);
      if (embeddedCostMatch) {
        costNum = parseInt(embeddedCostMatch[1], 10);
        if (embeddedCostMatch[2]) isVariableCost = true;
      }
    }

    // Non-Pool minor wound cost (e.g. Open Inner Eye: pool="Intellect plus 1 minor wound")
    const woundCostMatch = poolRaw.match(/\bplus\s+(\d+)\s+minor\s+wounds?\b/i);
    const minorWoundCost = woundCostMatch ? parseInt(woundCostMatch[1], 10) : undefined;

    // Expanded GM intrusion range on d20 (e.g. Gut Ripper: "from 1 on a d20 to 1–3 on a d20")
    const gmiRangeMatch = fullText.match(/GM\s+intrusion\s+range[^.]{0,100}?\b1[–-](\d+)\s+on\s+a\s+d20\b/i);
    const gmIntrusionMax = gmiRangeMatch ? parseInt(gmiRangeMatch[1], 10) : undefined;

    return {
      id: `crd_ability_${slugify(a.name)}`,
      sourcePack: 'crd_2026',
      slug: slugify(a.name),
      name: cleanText(a.name),
      ...(costNum !== undefined ? { cost: costNum } : {}),
      ...(costPool ? { costPool } : {}),
      ...(costPools.length > 1 ? { costPools } : {}),
      ...(costLabel ? { costLabel } : {}),
      ...(isVariableCost ? { isVariableCost: true } : {}),
      ...(minorWoundCost ? { minorWoundCost } : {}),
      ...(gmIntrusionMax && gmIntrusionMax > 1 ? { gmIntrusionMax } : {}),
      actionType,
      ...(actionText ? { actionText } : {}),
      ...(a.gr ? { genreRestricted: true } : {}),
      ...(a.note ? { note: cleanText(a.note) } : {}),
      ...(a.sidebar ? { sidebar: extractTextBlocks(a.sidebar).join(' ') } : {}),
      ...(a.dupmajor ? { dupMajor: a.dupmajor } : {}),
      ...(a.dupminor ? { dupMinor: a.dupminor } : {}),
      effects,
      summary: fullText,
      ref: cleanRef(a.ref),
    };
  });

  const cyphers = (raw.cypherList ?? []).map((c) => {
    const name = cleanText(c.name);
    const slug = slugify(name);
    const category = [];
    if (c.powerboost) category.push('power-boost');
    else if (c.manifest) category.push('manifest');
    else category.push('subtle');

    const powerTiers = Array.isArray(c.pow)
      ? c.pow.map((p) => cleanText(p)).filter(Boolean)
      : undefined;

    const genreForms =
      Array.isArray(c.genreitems) && c.genreitems.length > 0
        ? Object.fromEntries(
            c.genreitems
              .filter((pair) => Array.isArray(pair) && pair.length >= 2)
              .map(([item, genre]) => [cleanText(genre), cleanText(item)])
          )
        : undefined;

    const effect = extractTextBlocks(c.effect).join(' ');
    const explanation = extractTextBlocks(c.explanation).join(' ') || undefined;
    const notes = c.sidebar ? cleanText(c.sidebar) : undefined;
    const sourceRef = cleanRef(c.ref).join(', ');

    return {
      id: `crd_cyp_${slug}`,
      sourcePack: 'crd_2026',
      slug,
      name,
      category,
      ...(powerTiers && powerTiers.length > 0 ? { powerTiers } : {}),
      ...(c.nonstandard ? { nonstandard: true } : {}),
      effect,
      ...(explanation ? { explanation } : {}),
      ...(genreForms && Object.keys(genreForms).length > 0 ? { genreForms } : {}),
      ...(notes ? { notes } : {}),
      sourceRef,
    };
  });

  const catalog = {
    schemaVersion: 'cypher-catalog-v1',
    sourcePack: 'crd_2026',
    label: 'OG-CRD (2026 Core)',
    sourceUrl: 'https://callmepartario.github.io/og-crd/',
    version: raw.version,
    updated: raw.updated,
    license: 'Cypher Open License (https://col.montecookgames.com)',
    attribution:
      "Compiled from Old Gus' Cypher Reference Document (OG-CRD), published under the Cypher Open License. Not affiliated with Monte Cook Games, LLC.",
    skills,
    descriptors,
    species,
    types,
    flavors: [],
    foci,
    abilities,
    cyphers,
  };

  const mapNamed = (list) =>
    (Array.isArray(list) ? list : [])
      .map((item) => ({
        name: cleanText(item.dt ?? item.name ?? ''),
        description: extractTextBlocks(item.dd ?? item.description ?? '').join(' '),
        ...(item.effort === false ? { effortAllowed: false } : {}),
      }))
      .filter((item) => item.name);

  const genres = (Array.isArray(raw.genreList) ? raw.genreList : []).map((g) => {
    const genreName = cleanText(g.genre);
    const subgenre = g.subgenre ? cleanText(g.subgenre) : undefined;
    const woundsText = extractTextBlocks(g.wounds).join(' ') || undefined;
    let woundPacing;
    if (woundsText) {
      if (/\brealistic\b/i.test(woundsText)) woundPacing = 'realistic';
      else if (/\bheroic\b/i.test(woundsText)) woundPacing = 'heroic';
      else if (/\bstandard\b/i.test(woundsText)) woundPacing = 'standard';
    }
    const idSlug = subgenre ? `${slugify(genreName)}_${slugify(subgenre)}` : slugify(genreName);
    const characterBlocks = [
      ...extractTextBlocks(g.character),
      ...extractTextBlocks(g.characters),
    ];
    const speciesOptions = Array.isArray(g.speciesoptions)
      ? g.speciesoptions.map(cleanText).filter(Boolean)
      : [];
    const typeOptions = Array.isArray(g.typeoptions)
      ? g.typeoptions.map(cleanText).filter(Boolean)
      : [];
    const equipmentBlocks = extractTextBlocks(g.equipment);
    const equipmentTable = g.equipmenttable ? cleanText(g.equipmenttable) : undefined;
    const manifestCyphers = g.manifestcyphers
      ? extractTextBlocks(g.manifestcyphers).join(' ')
      : undefined;
    const backgroundOptions = extractTextBlocks(g.backgroundoptions);
    const alertObj =
      g.alert && (g.alert.name || g.alert.description)
        ? {
            name: cleanText(g.alert.name ?? ''),
            description: extractTextBlocks(g.alert.description).join(' '),
          }
        : undefined;

    return {
      id: idSlug.replace(/-/g, '_'),
      genre: genreName,
      ...(subgenre ? { subgenre } : {}),
      summary: extractTextBlocks(g.summary).join(' '),
      touchstones: extractTextBlocks(g.touchstones),
      ...(characterBlocks.length > 0 ? { character: characterBlocks } : {}),
      ...(g.skills ? { skills: extractTextBlocks(g.skills).join(' ') } : {}),
      skillsOptions: extractTextBlocks(g.skillsoptions),
      ...(g.species ? { species: extractTextBlocks(g.species).join(' ') } : {}),
      ...(speciesOptions.length > 0 ? { speciesOptions } : {}),
      ...(g.type ? { types: extractTextBlocks(g.type).join(' ') } : {}),
      ...(typeOptions.length > 0 ? { typeOptions } : {}),
      ...(g.focus ? { focus: extractTextBlocks(g.focus).join(' ') } : {}),
      focusOptions: extractTextBlocks(g.focusoptions),
      ...(g.currency ? { currency: extractTextBlocks(g.currency).join(' ') } : {}),
      ...(equipmentBlocks.length > 0 ? { equipment: equipmentBlocks } : {}),
      ...(equipmentTable ? { equipmentTable } : {}),
      ...(manifestCyphers ? { manifestCyphers } : {}),
      ...(backgroundOptions.length > 0 ? { backgroundOptions } : {}),
      ...(alertObj ? { alert: alertObj } : {}),
      ...(woundsText ? { wounds: woundsText } : {}),
      ...(woundPacing ? { woundPacing } : {}),
      ...(g.advancement ? { advancement: extractTextBlocks(g.advancement).join(' ') } : {}),
      abilitiesOrigin: extractTextBlocks(g.abilitiesorigin),
      abilitiesMid: extractTextBlocks(g.abilitiesmid),
      abilitiesHigh: extractTextBlocks(g.abilitieshigh),
      ref: cleanRef(g.ref),
    };
  });

  const tables = (Array.isArray(raw.tableList) ? raw.tableList : []).map((t) => ({
    name: cleanText(t.name ?? ''),
    cols: Array.isArray(t.cols) ? t.cols.map(cleanText) : [],
    rows: Array.isArray(t.rows)
      ? t.rows.map((row) => (Array.isArray(row) ? row.map(cleanText) : [cleanText(row)]))
      : [],
    ref: cleanRef(t.ref),
  }));

  const glossary = (Array.isArray(raw.glossaryList) ? raw.glossaryList : [])
    .map((entry) => ({
      term: cleanText(entry.dt ?? ''),
      def: cleanText(entry.def ?? ''),
    }))
    .filter((entry) => entry.term);

  const minorEffects = mapNamed(raw.minoreffectsList);
  const majorEffects = mapNamed(raw.majoreffectsList);
  const specialDamage = mapNamed(raw.specialdamageList);
  const modifications = (Array.isArray(raw.modificationList) ? raw.modificationList : [])
    .map((m) => ({
      name: cleanText(m.name ?? ''),
      items: extractTextBlocks(m.description),
    }))
    .filter((m) => m.name);
  const resourceActivities = (Array.isArray(raw.resourceList) ? raw.resourceList : [])
    .map((r) => ({
      name: cleanText(r.name ?? ''),
      cost: Number(r.cost ?? 0),
      ...(r.plus ? { plus: true } : {}),
      description: extractTextBlocks(r.description).join(' '),
      ...(r.sidebar ? { sidebar: extractTextBlocks(r.sidebar) } : {}),
    }))
    .filter((r) => r.name);
  const characteristics = (Array.isArray(raw.characteristicList) ? raw.characteristicList : [])
    .map((c) => ({
      term: cleanText(c.dt ?? ''),
      description: extractTextBlocks(c.dd),
      ...(c.sidebar ? { sidebar: extractTextBlocks(c.sidebar) } : {}),
      ref: cleanRef(c.ref),
    }))
    .filter((c) => c.term);

  const reference = {
    schemaVersion: 'og-crd-reference-v1',
    sourcePack: 'crd_2026',
    label: 'OG-CRD (2026 Reference Data)',
    sourceUrl: 'https://callmepartario.github.io/og-crd/',
    version: raw.version,
    updated: raw.updated,
    license: 'Cypher Open License (https://col.montecookgames.com)',
    attribution:
      "Compiled from Old Gus' Cypher Reference Document (OG-CRD), published under the Cypher Open License. Not affiliated with Monte Cook Games, LLC.",
    genres,
    powerShifts: mapNamed(raw.powershiftList),
    playerIntrusions: mapNamed(raw.playerintrusionList),
    gmIntrusions: extractTextBlocks(raw.gmintrusionList),
    minorEffects,
    majorEffects,
    specialDamage,
    modifications,
    resourceActivities,
    characteristics,
    tables,
    glossary,
    differences: mapNamed(raw.differenceList),
    arcIdeas: mapNamed(raw.arcideasList),
  };

  return { catalog, reference };
}

function parseCsrdAbilitiesList(htmlChunk) {
  const names = [];
  for (const m of htmlChunk.matchAll(/<li[^>]*>(.*?)<\/li>/gs)) {
    const anchorMatches = [...m[1].matchAll(/<a[^>]*href="#ability-[^"]*"[^>]*>(.*?)<\/a>/gs)];
    if (anchorMatches.length > 0) {
      names.push(cleanText(anchorMatches[0][1]));
    }
  }
  return names;
}

function buildOgCsrdCatalog(html, crdCyphers = []) {
  // Extract version/updated if present
  const verMatch = html.match(/version\s+([0-9.a-z]+)\s*\(([0-9-]+)\)/i);
  const version = verMatch ? verMatch[1] : 'legacy';
  const updated = verMatch ? verMatch[2] : '2025';

  // ---- 1. Core Types (4) ----
  const coreTypeMeta = [
    {
      id: 'type-warrior',
      name: 'Warrior',
      basePools: { might: 10, speed: 10, intellect: 8 },
      edge: { might: 0, speed: 0, intellect: 0, choiceBetween: ['might', 'speed'], choiceAmount: 1 },
      woundsBonus: { minor: 0, moderate: 0 },
      proficiencies: ['light_weapon', 'medium_weapon', 'heavy_weapon'],
      cypherLimit: 2,
      pickCountTier1: 4,
      equipment: [
        'Appropriate clothing',
        'Two weapons of your choice',
        '1 expensive item',
        '2 moderately priced items',
        'Up to 4 inexpensive items',
      ],
    },
    {
      id: 'type-adept',
      name: 'Adept',
      basePools: { might: 7, speed: 9, intellect: 12 },
      edge: { might: 0, speed: 0, intellect: 1 },
      woundsBonus: { minor: 0, moderate: 0 },
      proficiencies: ['light_weapon'],
      cypherLimit: 3,
      pickCountTier1: 4,
      equipment: [
        'Appropriate clothing',
        '2 expensive items',
        '2 moderately priced items',
        'Up to 4 inexpensive items',
      ],
    },
    {
      id: 'type-explorer',
      name: 'Explorer',
      basePools: { might: 10, speed: 9, intellect: 9 },
      edge: { might: 1, speed: 0, intellect: 0 },
      woundsBonus: { minor: 0, moderate: 0 },
      proficiencies: ['light_weapon', 'medium_weapon'],
      cypherLimit: 2,
      pickCountTier1: 4,
      equipment: [
        'Appropriate clothing',
        '1 weapon of your choice',
        '2 expensive items',
        '2 moderately priced items',
        'Up to 4 inexpensive items',
      ],
    },
    {
      id: 'type-speaker',
      name: 'Speaker',
      basePools: { might: 8, speed: 9, intellect: 11 },
      edge: { might: 0, speed: 0, intellect: 1 },
      woundsBonus: { minor: 0, moderate: 0 },
      proficiencies: ['light_weapon'],
      cypherLimit: 2,
      pickCountTier1: 4,
      equipment: [
        'Appropriate clothing',
        '1 light weapon of your choice',
        '2 expensive items',
        '2 moderately priced items',
        'Up to 4 inexpensive items',
      ],
    },
  ];

  const tierWordMap = {
    first: 1,
    second: 2,
    third: 3,
    fourth: 4,
    fifth: 5,
    sixth: 6,
  };

  const types = coreTypeMeta.map((meta, idx) => {
    const start = html.indexOf(`id="${meta.id}"`);
    const nextId = idx < coreTypeMeta.length - 1 ? `id="${coreTypeMeta[idx + 1].id}"` : 'id="additional-types"';
    const end = html.indexOf(nextId, start);
    const chunk = html.slice(start, end);

    const refMatch = chunk.match(/<p class="og-cite">.*?<\/p>/s);
    const refText = refMatch ? cleanText(refMatch[0]).replace(/^\(|\)$/g, '') : '';

    // Grab summary paragraph after cite
    const pMatch = chunk.match(/<p class="og-cite">.*?<\/p>\s*<p>(.*?)<\/p>/s);
    const summary = pMatch ? cleanText(pMatch[1]) : '';

    // Parse tier ability lists
    const tierAbilities = {};
    for (const [word, num] of Object.entries(tierWordMap)) {
      const tierHeadingRe = new RegExp(
        `<h5[^>]*>${word}-Tier ${meta.name}[\\s\\S]*?<ul class="og-abilities-list[^>]*>([\\s\\S]*?)<\\/ul>`,
        'i'
      );
      const tm = chunk.match(tierHeadingRe);
      if (tm) {
        tierAbilities[num] = parseCsrdAbilitiesList(tm[1]);
      }
    }

    return {
      id: `csrd_type_${slugify(meta.name)}`,
      sourcePack: 'csrd_2015',
      slug: slugify(meta.name),
      name: meta.name,
      genres: ['All Genres (Legacy)'],
      summary,
      progressionMode: 'pick_per_tier',
      basePools: meta.basePools,
      bonusPoolPoints: 6,
      edge: meta.edge,
      woundsBonus: meta.woundsBonus,
      proficiencies: meta.proficiencies,
      cypherLimit: meta.cypherLimit,
      startingAbilities: [],
      pickCountTier1: meta.pickCountTier1,
      tierAbilities,
      equipment: meta.equipment,
      conversionNotes: [
        'Legacy 2015–2025 Core Type: uses base Pools + 6 flex points + choose 4 Tier 1 abilities (and supports optional Flavors).',
        'Default 2026 Wounds capacity (3 Minor / 3 Moderate / 3 Major) is applied; adjust via GM override if desired.',
        'Legacy "practiced with weapons" flags are mapped to 2026 "Freely use" weapon proficiencies.',
      ],
      ref: cleanRef(refText),
    };
  });

  // ---- 2. Flavors (10) ----
  const fStart = html.indexOf('id="chapter-6-flavor"');
  const fEnd = html.indexOf('id="additional-flavors"', fStart);
  const fChunk = html.slice(fStart, fEnd);
  const flavorHeaders = [
    ...fChunk.matchAll(/<h4[^>]*id="(flavor-[^"]+)"[^>]*>(.*?)<a class="og-h-anchor"/gs),
  ];
  const flavors = flavorHeaders.map((hm, idx) => {
    const start = hm.index;
    const end = idx < flavorHeaders.length - 1 ? flavorHeaders[idx + 1].index : fChunk.length;
    const block = fChunk.slice(start, end);
    const name = cleanText(hm[2]);
    const refMatch = block.match(/<p class="og-cite">.*?<\/p>/s);
    const refText = refMatch ? cleanText(refMatch[0]).replace(/^\(|\)$/g, '') : '';
    const pMatch = block.match(/<p class="og-cite">.*?<\/p>\s*<p>(.*?)<\/p>/s);
    const summary = pMatch ? cleanText(pMatch[1]) : '';

    const tiers = {};
    for (const [word, num] of Object.entries(tierWordMap)) {
      const re = new RegExp(
        `<h5[^>]*>${word}-Tier[^<]*[\\s\\S]*?<ul class="og-abilities-list[^>]*>([\\s\\S]*?)<\\/ul>`,
        'i'
      );
      const tm = block.match(re);
      if (tm) tiers[num] = parseCsrdAbilitiesList(tm[1]);
    }

    return {
      id: `csrd_flavor_${slugify(name)}`,
      sourcePack: 'csrd_2015',
      slug: slugify(name),
      name,
      summary,
      tiers,
      ref: cleanRef(refText),
    };
  });

  // ---- 3. Descriptors (50) ----
  const dStart = html.indexOf('id="chapter-7-descriptor"');
  const dEnd = html.indexOf('id="customizing-descriptors"', dStart);
  const dChunk = html.slice(dStart, dEnd);
  const descHeaders = [
    ...dChunk.matchAll(/<h5[^>]*id="(descriptor-[^"]+)"[^>]*>(.*?)<a class="og-h-anchor"/gs),
  ];

  const descriptors = descHeaders.map((hm, idx) => {
    const start = hm.index;
    const end = idx < descHeaders.length - 1 ? descHeaders[idx + 1].index : dChunk.length;
    const block = dChunk.slice(start, end);
    const name = cleanText(hm[2]);
    const refMatch = block.match(/<p class="og-cite">.*?<\/p>/s);
    const refText = refMatch ? cleanText(refMatch[0]).replace(/^\(|\)$/g, '') : '';
    const pMatch = block.match(/<p class="og-cite">.*?<\/p>\s*<p>(.*?)<\/p>/s);
    const description = pMatch ? cleanText(pMatch[1]) : '';

    const ulMatch = block.match(/<ul class="list-unstyled og-ind">([\s\S]*?)<\/ul>/i);
    const items = ulMatch
      ? [...ulMatch[1].matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gs)].map((m) => cleanText(m[1]))
      : [];

    const modifiers = {};
    let bonusChoicePoints = 0;
    const skills = [];
    const inabilities = [];
    const traits = [];
    const equipment = [];
    let armorBonus = 0;
    let recoveryBonus = 0;
    let specialPool;
    const rawLines = [];

    for (const line of items) {
      if (/^Initial Link/i.test(line)) continue;
      rawLines.push(line);

      const colonIdx = line.indexOf(':');
      const label = colonIdx > 0 ? line.slice(0, colonIdx).trim() : '';
      const text = colonIdx > 0 ? line.slice(colonIdx + 1).trim() : line;

      // Stat pool modifiers (e.g. "+2 to your Intellect Pool", "−2 to your Speed Pool", "+2 to your Might Pool, and +2 to your Intellect Pool")
      for (const pm of text.matchAll(/([+\-−]\d+)\s+to\s+(?:your\s+)?(Might|Speed|Intellect)\s+Pool/gi)) {
        const val = parseInt(pm[1].replace('−', '-'), 10);
        const stat = pm[2].toLowerCase();
        modifiers[stat] = (modifiers[stat] ?? 0) + val;
      }

      const flexMatch = text.match(/(\d+)\s+additional points? to divide among your stat Pools/i);
      if (flexMatch) {
        bonusChoicePoints += parseInt(flexMatch[1], 10);
      }

      // Special Pool (e.g. Lucky descriptor's Luck Pool)
      const spMatch = text.match(
        /additional Pool called\s+([A-Za-z]+)\s+that begins with\s+(\d+)\s+points?/i
      );
      if (spMatch) {
        specialPool = { name: spMatch[1], max: parseInt(spMatch[2], 10) };
      }

      const armorMatch = text.match(/\+(\d+)\s+to\s+Armor\b/i);
      if (armorMatch) {
        armorBonus += parseInt(armorMatch[1], 10);
      }

      const recMatch = text.match(/(?:\+|add\s+)(\d+)\s+to\s+(?:the points you regain when you make a\s+)?(?:your\s+)?recovery roll/i);
      if (recMatch) {
        recoveryBonus += parseInt(recMatch[1], 10);
      }

      if (/^Skills?$/i.test(label)) {
        skills.push(text);
      } else if (/^Inabilit/i.test(label)) {
        inabilities.push(text);
      } else if (/^(?:Additional )?Equipment$/i.test(label)) {
        equipment.push(text);
      } else {
        traits.push({ label: label || 'Trait', text });
      }
    }

    const hasMods = Object.keys(modifiers).length > 0 || bonusChoicePoints > 0;
    const poolBonus = hasMods
      ? {
          kind: 'modifiers',
          ...(Object.keys(modifiers).length > 0 ? { modifiers } : {}),
          ...(bonusChoicePoints > 0 ? { bonusChoicePoints } : {}),
        }
      : { kind: 'none' };

    const rawSourceText = rawLines.join(' ');
    const conversionNotes = detectLegacyConversionNotes(rawSourceText, 'descriptor');
    const modCount = Object.values(modifiers).reduce((a, b) => a + Math.abs(b), 0) + bonusChoicePoints;
    if (modCount > 2 || skills.length > 1 || inabilities.length > 0) {
      conversionNotes.unshift(
        'Faithful Legacy Descriptor: preserves original 2015–2025 Pool modifiers, skills, inabilities, and starting gear (2026 core descriptors grant +2 Pool and 1 of 2 skills).'
      );
    }

    return {
      id: `csrd_desc_${slugify(name)}`,
      sourcePack: 'csrd_2015',
      slug: slugify(name),
      name,
      description,
      poolBonus,
      ...(skills.length > 0 ? { skills } : {}),
      ...(inabilities.length > 0 ? { inabilities } : {}),
      ...(traits.length > 0 ? { traits } : {}),
      ...(equipment.length > 0 ? { equipment } : {}),
      ...(armorBonus > 0 ? { armorBonus } : {}),
      ...(recoveryBonus > 0 ? { recoveryBonus } : {}),
      ...(specialPool ? { specialPool } : {}),
      rawSourceText,
      ...(conversionNotes.length > 0 ? { conversionNotes: [...new Set(conversionNotes)] } : {}),
      ref: cleanRef(refText),
    };
  });

  // ---- 4. Foci (142) ----
  const foStart = html.indexOf('id="focus-foci"');
  const foEnd = html.indexOf('id="focus-creating-new-foci"', foStart);
  const foChunk = html.slice(foStart, foEnd);
  const focusHeaders = [
    ...foChunk.matchAll(/<h5[^>]*id="(focus-[^"]+)"[^>]*>(.*?)<a class="og-h-anchor"/gs),
  ];

  const foci = focusHeaders.map((hm, idx) => {
    const start = hm.index;
    const end = idx < focusHeaders.length - 1 ? focusHeaders[idx + 1].index : foChunk.length;
    const block = foChunk.slice(start, end);
    const name = cleanText(hm[2]);
    const refMatch = block.match(/<p class="og-cite">.*?<\/p>/s);
    const refText = refMatch ? cleanText(refMatch[0]).replace(/^\(|\)$/g, '') : '';
    const pMatch = block.match(/<p class="og-cite">.*?<\/p>\s*<p>(.*?)<\/p>/s);
    const summary = pMatch ? cleanText(pMatch[1]) : '';

    const ulMatch = block.match(/<ul class="og-abilities-list">([\s\S]*?)<\/ul>/i);
    const tierMap = new Map();
    const equipment = [];
    if (ulMatch) {
      for (const li of ulMatch[1].matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gs)) {
        const inner = li[1];
        const text = cleanText(inner);
        const eqMatch = text.match(/^Additional Equipment:\s*(.+)$/i);
        if (eqMatch) {
          equipment.push(eqMatch[1]);
          continue;
        }
        const tMatch = text.match(/^Tier\s+(\d):\s*/i);
        if (!tMatch) continue;
        const tierNum = parseInt(tMatch[1], 10);
        const anchors = [...inner.matchAll(/<a[^>]*href="#ability-[^"]*"[^>]*>(.*?)<\/a>/gs)].map((a) => {
          const cleaned = cleanText(a[1]).replace(/^⚡\s*/, '').trim();
          return cleaned === 'Venemous Strike' ? 'Venomous Strike' : cleaned;
        });
        if (anchors.length === 0) continue;

        if (!tierMap.has(tierNum)) tierMap.set(tierNum, []);
        if (anchors.length > 1 && /\bor\b/i.test(text)) {
          tierMap.get(tierNum).push({ name: anchors[0], alternatives: anchors.slice(1) });
        } else {
          for (const abName of anchors) {
            tierMap.get(tierNum).push({ name: abName });
          }
        }
      }
    }

    const tiers = [...tierMap.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([tier, abilities]) => ({ tier, abilities }));

    return {
      id: `csrd_focus_${slugify(name)}`,
      sourcePack: 'csrd_2015',
      slug: slugify(name),
      name,
      genres: [{ name: 'All Genres (Legacy)' }],
      summary,
      progressionMode: 'linear_grant',
      equipment,
      tiers,
      conversionNotes: [
        'Legacy linear Focus: grants its Tier 1 abilities directly (rather than the 2026 "pick 2 Tier 1 + prerequisite tree" model).',
      ],
      ref: cleanRef(refText),
    };
  });

  // ---- 5. Abilities (1,507 — split by <li id="ability-..."> boundaries so unclosed <li> tags don't swallow the next entry) ----
  const aStart = html.indexOf('id="chapter-9-abilities"');
  const aEnd = html.indexOf('id="chapter-10-equipment"', aStart);
  const aChunk = html.slice(aStart, aEnd);
  const abilityHeaders = [...aChunk.matchAll(/<li[^>]*id="(ability-[^"]+)"[^>]*>/gs)];
  const abilityItems = abilityHeaders.map((hm, idx) => {
    const start = hm.index + hm[0].length;
    const end = idx + 1 < abilityHeaders.length ? abilityHeaders[idx + 1].index : aChunk.length;
    let slice = aChunk.slice(start, end);
    const sectionBreak = slice.search(/<\/ul>|<h[2-5]\b/i);
    if (sectionBreak >= 0) slice = slice.slice(0, sectionBreak);
    return [hm[0], hm[1], slice];
  });

  const seenSlugs = new Map();
  const abilities = [];
  for (const am of abilityItems) {
    const rawHtml = am[2];
    const fullText = cleanText(rawHtml);
    const strongMatch = rawHtml.match(/<strong>(.*?)<\/strong>/s);
    if (!strongMatch) continue;

    const headerText = cleanText(strongMatch[1]).replace(/:\s*$/, '');
    const parenMatch = headerText.match(/^(.*?)\s*\(([^)]+)\)\s*$/);
    const name = (parenMatch ? parenMatch[1] : headerText).trim();
    const costRaw = parenMatch ? parenMatch[2].trim() : '';

    // Parse cost, pool(s), variable (+)
    let cost;
    let costPool;
    let costPools = [];
    let costLabel;
    let isVariableCost = false;
    if (costRaw) {
      costPools = normalizeStats(costRaw);
      costPool = costPools[0];
      const cMatch = costRaw.match(/(\d+)(\+)?\s+(Might|Speed|Intellect)/i);
      if (cMatch) {
        cost = parseInt(cMatch[1], 10);
        isVariableCost = Boolean(cMatch[2]);
      } else if (/variable/i.test(costRaw)) {
        costLabel = 'variable';
        isVariableCost = true;
      }
    }

    // Extract ref from trailing <span class="og-ref">
    const refMatches = [...rawHtml.matchAll(/<span class="og-ref">\(([^)]+)\)<\/span>/g)].map((r) =>
      cleanText(r[1])
    );

    // Strip leading "<strong>...</strong>" and trailing "(page)" for clean summary
    let bodyHtml = rawHtml.replace(strongMatch[0], '');
    bodyHtml = bodyHtml.replace(/<span class="og-ref">.*?<\/span>\s*(?:<\/p>)?\s*(?:<\/li>)?\s*$/i, '</p>');
    const bodyText = cleanText(bodyHtml);

    const { actionType, actionText } = parseAbilityActionTiming(bodyText);
    const conversionNotes = detectLegacyConversionNotes(bodyText, 'ability');

    const baseSlug = slugify(name);
    const count = (seenSlugs.get(baseSlug) ?? 0) + 1;
    seenSlugs.set(baseSlug, count);
    const slug = count > 1 ? `${baseSlug}-${count}` : baseSlug;

    abilities.push({
      id: `csrd_ability_${slug}`,
      sourcePack: 'csrd_2015',
      slug,
      name,
      ...(cost !== undefined ? { cost } : {}),
      ...(costPool ? { costPool } : {}),
      ...(costPools.length > 1 ? { costPools } : {}),
      ...(costLabel ? { costLabel } : {}),
      ...(isVariableCost ? { isVariableCost: true } : {}),
      actionType,
      ...(actionText ? { actionText } : {}),
      effects: [bodyText],
      summary: bodyText,
      rawSourceText: fullText,
      ...(conversionNotes.length > 0 ? { conversionNotes } : {}),
      ref: refMatches,
    });
  }

  // Normalize ability reference casing across types, flavors, and foci to match canonical ability names
  const canonicalAbilityName = new Map();
  for (const ab of abilities) {
    const key = ab.name.trim().toLowerCase();
    if (!canonicalAbilityName.has(key)) {
      canonicalAbilityName.set(key, ab.name);
    }
  }
  const normalizeRefName = (name) => canonicalAbilityName.get(name.trim().toLowerCase()) ?? name;
  for (const t of types) {
    for (const tierKey of Object.keys(t.tierAbilities ?? {})) {
      t.tierAbilities[tierKey] = t.tierAbilities[tierKey].map(normalizeRefName);
    }
  }
  for (const fl of flavors) {
    for (const tierKey of Object.keys(fl.tiers ?? {})) {
      fl.tiers[tierKey] = fl.tiers[tierKey].map(normalizeRefName);
    }
  }
  for (const f of foci) {
    for (const tr of f.tiers ?? []) {
      tr.abilities = tr.abilities.map((ab) => ({
        ...ab,
        name: normalizeRefName(ab.name),
        ...(ab.alternatives ? { alternatives: ab.alternatives.map(normalizeRefName) } : {}),
      }));
    }
  }

  const cyphers = parseCsrdCyphers(html, crdCyphers);

  return {
    schemaVersion: 'cypher-catalog-v1',
    sourcePack: 'csrd_2015',
    label: 'OG-CSRD (2015–2025 Legacy)',
    sourceUrl: 'https://callmepartario.github.io/og-csrd/',
    version,
    updated,
    license: 'Cypher System Open License (https://csol.montecookgames.com)',
    attribution:
      "Compiled from Old Gus' Cypher System Reference Document (OG-CSRD), published under the Cypher System Open License. Not affiliated with Monte Cook Games, LLC.",
    skills: [],
    descriptors,
    species: [],
    types,
    flavors,
    foci,
    abilities,
    cyphers,
  };
}

const CSRD_POWER_BOOST_IDS = new Set([
  'cypher-area-boost',
  'cypher-burst-boost',
  'cypher-damage-boost',
  'cypher-efficacy-boost',
  'cypher-efficacy-boost-major',
  'cypher-efficacy-boost-minor',
  'cypher-energy-boost',
  'cypher-range-boost',
  'cypher-shift-boost',
  'cypher-stunt-boost',
  'cypher-target-boost',
]);

function normalizeCypherName(name) {
  return cleanText(name)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function parseCsrdCyphers(html, crdCyphers = []) {
  const crdByNormName = new Map();
  for (const c of crdCyphers) {
    crdByNormName.set(normalizeCypherName(c.name), c.id);
  }

  const h6Regex = /<h6[^>]*id="([^"]+)"[^>]*>([\s\S]*?)<\/h6>/gi;
  const matches = [];
  let m;
  while ((m = h6Regex.exec(html)) !== null) {
    const htmlId = m[1];
    const inner = m[2];
    if (!/og-cypher-(manifest|subtle|fantastic)/.test(inner)) continue;

    let genrePack = null;
    if (htmlId.startsWith('cypher-')) {
      genrePack = CSRD_POWER_BOOST_IDS.has(htmlId) ? 'Power Boost' : 'Core';
    } else if (htmlId.startsWith('fantasy-cypher-')) {
      genrePack = 'Fantasy';
    } else if (htmlId.startsWith('modern-magic-cypher-')) {
      genrePack = 'Modern Magic';
    } else if (htmlId.startsWith('horror-cypher-')) {
      genrePack = 'Horror';
    } else if (htmlId.startsWith('fairy-tale-cypher-')) {
      genrePack = 'Fairy Tale';
    } else if (htmlId.startsWith('weird-west-cypher-')) {
      genrePack = 'Weird West';
    } else if (
      htmlId.startsWith('ai-fashioned-manifest-cypher-') ||
      htmlId.startsWith('scavenger-subtle-cypher-')
    ) {
      genrePack = 'Post-Apocalyptic';
    }
    if (!genrePack) continue;

    matches.push({ htmlId, inner, genrePack, start: m.index, end: m.index + m[0].length });
  }

  const results = [];
  const usedIds = new Set();

  for (let i = 0; i < matches.length; i++) {
    const entry = matches[i];
    const nextMatchStart = i + 1 < matches.length ? matches[i + 1].start : html.length;
    const rawSlice = html.slice(entry.end, Math.min(nextMatchStart, entry.end + 6000));
    const sectionEndMatch = rawSlice.search(/<\/?(?:h[2-5]|section)\b/i);
    const block = sectionEndMatch >= 0 ? rawSlice.slice(0, sectionEndMatch) : rawSlice;

    // Extract clean name (strip icon spans & permalink anchor)
    const nameRaw = entry.inner
      .replace(/<span[^>]*class="[^"]*og-icon[^"]*"[^>]*>[\s\S]*?<\/span>/gi, '')
      .replace(/<a[^>]*class="[^"]*og-h-anchor[^"]*"[^>]*>[\s\S]*?<\/a>/gi, '');
    const name = cleanText(nameRaw);
    if (!name) continue;

    // Extract Level, Form, Effect, Special from <li> items
    const levelMatch = block.match(/<strong>\s*Level:\s*<\/strong>\s*([\s\S]*?)(?:<\/p>|<\/li>)/i);
    const effectMatch = block.match(/<strong>\s*Effect:\s*<\/strong>\s*([\s\S]*?)(?:<\/li>|<\/ul>)/i);
    if (!levelMatch || !effectMatch) continue;

    const formMatch = block.match(/<strong>\s*Form:\s*<\/strong>\s*([\s\S]*?)(?:<\/p>|<\/li>)/i);
    const specialMatch = block.match(/<strong>\s*Special:\s*<\/strong>\s*([\s\S]*?)(?:<\/li>|<\/ul>)/i);
    const refMatch = block.match(/class="og-ref"[^>]*>\s*\(?([\s\S]*?)\)?\s*<\/span>/i);

    const levelFormula = cleanText(levelMatch[1]);
    const effect = cleanText(effectMatch[1]);
    const defaultForm = formMatch ? cleanText(formMatch[1]) : undefined;
    const notes = specialMatch ? cleanText(specialMatch[1]) : undefined;
    const sourceRef = refMatch ? cleanText(refMatch[1]).replace(/^\(|\)$/g, '').trim() : '';

    // Exclude EasyMagic.App malware example inside Modern Magic sidebar
    if (/easymagic\.app/i.test(name)) continue;

    const category = [];
    if (entry.genrePack === 'Power Boost') {
      category.push('power-boost');
    }
    if (/og-cypher-subtle/.test(entry.inner)) category.push('subtle');
    if (/og-cypher-manifest/.test(entry.inner)) category.push('manifest');
    if (/og-cypher-fantastic/.test(entry.inner)) category.push('fantastic');
    if (category.length === 0) category.push('manifest');

    const packSlug = slugify(entry.genrePack).replace(/-/g, '_');
    const slug = slugify(name);
    let id = `csrd_${packSlug}_${slug}`;
    let counter = 2;
    while (usedIds.has(id)) {
      id = `csrd_${packSlug}_${slug}_${counter++}`;
    }
    usedIds.add(id);

    // Match against OG-CRD 2026 equivalents (exact name or base name before parenthetical)
    const normName = normalizeCypherName(name);
    const baseNorm = normalizeCypherName(name.replace(/\s*\([^)]*\)\s*$/, ''));
    const crdEquivalentId =
      crdByNormName.get(normName) ??
      (baseNorm !== normName ? crdByNormName.get(baseNorm) : undefined);

    results.push({
      id,
      sourcePack: 'csrd_2015',
      slug,
      name,
      category,
      genrePack: entry.genrePack,
      ...(levelFormula ? { levelFormula } : {}),
      effect,
      ...(defaultForm ? { defaultForm } : {}),
      ...(notes ? { notes } : {}),
      sourceRef,
      ...(crdEquivalentId ? { crdEquivalentId } : {}),
    });
  }

  return results;
}

function parseArg(flag) {
  const idx = process.argv.indexOf(flag);
  return idx >= 0 && process.argv[idx + 1] ? process.argv[idx + 1] : null;
}

async function readOrFetch(localPath, url, label) {
  if (localPath) {
    console.log(`Reading ${label} from ${localPath}...`);
    return fs.readFileSync(localPath, 'utf8');
  }
  console.log(`Fetching ${label} from ${url}...`);
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to fetch ${label}: HTTP ${res.status}`);
  }
  return res.text();
}

async function main() {
  const crdPath = parseArg('--crd');
  const csrdPath = parseArg('--csrd');

  const [crdSource, csrdSource] = await Promise.all([
    readOrFetch(crdPath, OG_CRD_URL, 'OG-CRD (2026)'),
    readOrFetch(csrdPath, OG_CSRD_URL, 'OG-CSRD (2015–2025)'),
  ]);

  const { catalog: crdCatalog, reference: crdReference } = buildOgCrdCatalog(crdSource);
  const csrdCatalog = buildOgCsrdCatalog(csrdSource, crdCatalog.cyphers);

  fs.mkdirSync(OUT_DIR, { recursive: true });

  const crdOut = path.join(OUT_DIR, 'og-crd.json');
  const crdRefOut = path.join(OUT_DIR, 'og-crd-reference.json');
  const csrdOut = path.join(OUT_DIR, 'og-csrd.json');
  const artifactsOut = path.join(OUT_DIR, 'artifacts-og-csrd.json');

  fs.writeFileSync(crdOut, JSON.stringify(crdCatalog));
  fs.writeFileSync(crdRefOut, JSON.stringify(crdReference));
  fs.writeFileSync(csrdOut, JSON.stringify(csrdCatalog));

  console.log('\nSynced OG-CRD (2026):', {
    version: crdCatalog.version,
    updated: crdCatalog.updated,
    skills: crdCatalog.skills.length,
    descriptors: crdCatalog.descriptors.length,
    species: crdCatalog.species.length,
    types: crdCatalog.types.length,
    foci: crdCatalog.foci.length,
    abilities: crdCatalog.abilities.length,
    cyphers: crdCatalog.cyphers.length,
    bytes: fs.statSync(crdOut).size,
  });

  console.log('Synced OG-CRD Reference (2026):', {
    genres: crdReference.genres.length,
    powerShifts: crdReference.powerShifts.length,
    playerIntrusions: crdReference.playerIntrusions.length,
    gmIntrusions: crdReference.gmIntrusions.length,
    tables: crdReference.tables.length,
    glossary: crdReference.glossary.length,
    differences: crdReference.differences.length,
    arcIdeas: crdReference.arcIdeas.length,
    bytes: fs.statSync(crdRefOut).size,
  });

  console.log('Synced OG-CSRD (2015–2025):', {
    version: csrdCatalog.version,
    updated: csrdCatalog.updated,
    types: csrdCatalog.types.length,
    flavors: csrdCatalog.flavors.length,
    descriptors: csrdCatalog.descriptors.length,
    foci: csrdCatalog.foci.length,
    abilities: csrdCatalog.abilities.length,
    cyphers: csrdCatalog.cyphers.length,
    bytes: fs.statSync(csrdOut).size,
  });

  if (fs.existsSync(artifactsOut)) {
    const artPack = JSON.parse(fs.readFileSync(artifactsOut, 'utf8'));
    const upstreamDeps = (csrdSource.match(/<strong>\s*Depletion:\s*<\/strong>/gi) ?? []).length;
    console.log('Checked artifacts-og-csrd.json (separately maintained):', {
      localArtifacts: artPack.artifacts?.length ?? 0,
      upstreamDepletionEntries: upstreamDeps,
    });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
