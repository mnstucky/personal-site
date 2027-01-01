export type WizardStep = 1 | 2 | 3 | 4 | 5 | 6;

export const STEP_LABELS: Array<{ id: WizardStep; title: string }> = [
  { id: 1, title: 'Genre' },
  { id: 2, title: 'Type' },
  { id: 3, title: 'Descriptor' },
  { id: 4, title: 'Species' },
  { id: 5, title: 'Focus' },
  { id: 6, title: 'Skills & Review' },
];
