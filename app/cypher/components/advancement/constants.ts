import type { OtherAdvancementKind } from '../../../types/cypher';

export const OTHER_ADVANCEMENT_OPTIONS: Array<{
  kind: OtherAdvancementKind;
  title: string;
  subtitle: string;
}> = [
  {
    kind: 'focus_ability',
    title: 'Focus Ability',
    subtitle: 'Pick a connected node from your Focus skill tree',
  },
  {
    kind: 'genre_ability',
    title: 'Genre Ability (Tier 3+)',
    subtitle: 'Choose a genre ability (OG-CRD Tier 3 or higher)',
  },
  {
    kind: 'recovery_bonus',
    title: '+2 Recovery Rolls',
    subtitle: 'Permanently add +2 to all recovery rolls',
  },
  {
    kind: 'armor_proficiency',
    title: 'Armor Proficiency',
    subtitle: 'Freely use Light, Medium & Heavy armor',
  },
  {
    kind: 'weapon_proficiency',
    title: 'Weapon Proficiency',
    subtitle: 'Freely use Light, Medium & Heavy weapons',
  },
  {
    kind: 'type_ability',
    title: 'Type / Flavor Ability',
    subtitle: 'Add a Type, Flavor, or extra special ability',
  },
  {
    kind: 'custom',
    title: 'Custom / Legacy Other',
    subtitle: 'Record any house-rule or classic CSRD option',
  },
];
