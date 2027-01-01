function rollDieLocal(sides: number): number {
  return Math.floor(Math.random() * sides) + 1;
}

export interface DepletionRollResult {
  dieLabel: string;
  roll: number;
  depleted: boolean;
  parseable: boolean;
  gmIntrusion?: boolean;
  summary: string;
}

export function rollArtifactDepletion(depletion: string | undefined): DepletionRollResult {
  const raw = (depletion ?? '').trim();
  if (!raw || raw === '—' || raw === '-' || /^none$/i.test(raw)) {
    return {
      dieLabel: 'none',
      roll: 0,
      depleted: false,
      parseable: false,
      summary: `No depletion roll (${raw || '—'})`,
    };
  }
  // GM-ruled em-dash strings (e.g. Wonder Onesie, Shirt of Nettles) without a secondary roll
  if (/^[—-]\s*\(/.test(raw)) {
    return {
      dieLabel: 'none',
      roll: 0,
      depleted: false,
      parseable: false,
      summary: `No fixed depletion roll — GM-ruled (${raw})`,
    };
  }
  if (/^automatic$/i.test(raw)) {
    return {
      dieLabel: 'auto',
      roll: 1,
      depleted: true,
      parseable: true,
      summary: 'Automatic depletion — DEPLETED!',
    };
  }
  // Conditional automatic depletion (e.g. Gate Ring: "Automatic (if gate is formed)")
  if (/^automatic\b/i.test(raw)) {
    return {
      dieLabel: 'auto',
      roll: 0,
      depleted: false,
      parseable: false,
      summary: `Conditional automatic depletion — confirm trigger (${raw})`,
    };
  }
  // Formula-based threshold (e.g. Probability Regulator, Steorraform)
  if (/^\d+\s*[×x*]\s*/i.test(raw)) {
    const dieMatch = raw.match(/\bin\s*(?:1\s*)?d(\d+)\b/i);
    const sides = dieMatch ? parseInt(dieMatch[1], 10) : 20;
    const roll = rollDieLocal(sides);
    return {
      dieLabel: `d${sides}`,
      roll,
      depleted: false,
      parseable: false,
      summary: `Rolled ${roll} on d${sides} — compare against formula: ${raw}`,
    };
  }
  const match = raw.match(/(\d+)(?:\s*[-–]\s*(\d+))?\s*in\s*(?:1\s*)?d(\d+)/i);
  if (!match) {
    return {
      dieLabel: 'd20',
      roll: rollDieLocal(20),
      depleted: false,
      parseable: false,
      summary: `Manual depletion check (${raw})`,
    };
  }
  const low = parseInt(match[1], 10);
  const high = match[2] ? parseInt(match[2], 10) : low;
  const sides = parseInt(match[3], 10);
  const roll = rollDieLocal(sides);
  const triggered = roll >= low && roll <= high;
  const rangeText = `${low}${high !== low ? `–${high}` : ''}`;

  // Omni Orb: "1 in 1d6 (instead of depleting, a roll of 1 means the user experiences a GM intrusion...)"
  if (/instead\s+of\s+depleting/i.test(raw) && /gm\s+intrusion/i.test(raw)) {
    return {
      dieLabel: `d${sides}`,
      roll,
      depleted: false,
      parseable: true,
      gmIntrusion: triggered,
      summary: triggered
        ? `Rolled ${roll} on d${sides} (range ${rangeText}) — GM Intrusion (does NOT deplete)!`
        : `Rolled ${roll} on d${sides} (safe vs ${raw})`,
    };
  }

  // Partial depletion (e.g. Your Mama's Biker Jacket: "— for the main effect, 1 in 1d10 for the secondary ability")
  if (/^[—-]\s+for\s+the\s+main\s+effect/i.test(raw)) {
    return {
      dieLabel: `d${sides}`,
      roll,
      depleted: triggered,
      parseable: true,
      summary: triggered
        ? `Rolled ${roll} on d${sides} (range ${rangeText}) — secondary ability DEPLETED (main effect never depletes)!`
        : `Rolled ${roll} on d${sides} (secondary ability safe; main effect never depletes)`,
    };
  }

  return {
    dieLabel: `d${sides}`,
    roll,
    depleted: triggered,
    parseable: true,
    summary: triggered
      ? `Rolled ${roll} on d${sides} (range ${rangeText}) — DEPLETED!`
      : `Rolled ${roll} on d${sides} (safe vs ${raw})`,
  };
}
