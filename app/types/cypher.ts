export enum SkillLevel {
  TRAINED = 'TRAINED',
  SPECIALIZED = 'SPECIALIZED'
}

export enum StatType {
  MIGHT = 'MIGHT',
  SPEED = 'SPEED',
  INTELLECT = 'INTELLECT'
}

export enum DamageTrack {
  HALE = 'HALE',
  IMPAIRED = 'IMPAIRED',
  DEBILITATED = 'DEBILITATED',
  DEAD = 'DEAD'
}

export interface Skill {
  id: string;
  name: string;
  level: SkillLevel;
}

export interface Ability {
  id: string;
  name: string;
  description: string | null;
  cost: number;
  statType: StatType | null;
}

export interface Cypher {
  id: string;
  name: string;
  level: number | null;
  effect: string | null;
}

export interface Artifact {
  id: string;
  name: string;
  level: number | null;
  effect: string | null;
  depletion: string | null;
}

export interface Item {
  id: string;
  name: string;
  description: string | null;
}

export interface Character {
  id: string;
  createdAt: string;
  updatedAt: string;
  name: string;
  descriptor: string;
  type: string;
  focus: string;
  tier: number;
  effort: number;
  xp: number;
  mightPool: number;
  mightEdge: number;
  mightMax: number;
  speedPool: number;
  speedEdge: number;
  speedMax: number;
  intellectPool: number;
  intellectEdge: number;
  intellectMax: number;
  recoveryRollsUsed: number;
  damageTrack: DamageTrack;
  armor: number;
  skills: Skill[];
  abilities: Ability[];
  cyphers: Cypher[];
  artifacts: Artifact[];
  inventory: Item[];
}
