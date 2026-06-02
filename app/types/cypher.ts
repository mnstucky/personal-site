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
  id: number;
  name: string;
  level: SkillLevel;
  characterId: number;
}

export interface Ability {
  id: number;
  name: string;
  description: string | null;
  cost: number;
  statType: StatType | null;
  characterId: number;
}

export interface Cypher {
  id: number;
  name: string;
  level: number | null;
  effect: string | null;
  characterId: number;
}

export interface Artifact {
  id: number;
  name: string;
  level: number | null;
  effect: string | null;
  depletion: string | null;
  characterId: number;
}

export interface Item {
  id: number;
  name: string;
  description: string | null;
  characterId: number;
}

export interface Character {
  id: number;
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
  skills?: Skill[];
  abilities?: Ability[];
  cyphers?: Cypher[];
  artifacts?: Artifact[];
  inventory?: Item[];
}
