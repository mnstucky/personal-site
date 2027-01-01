import type { ReactNode } from 'react';

export function numVal(v: string, fallback = 0): number {
  const parsed = parseInt(v, 10);
  return Number.isNaN(parsed) ? fallback : parsed;
}

export function replaceAt<T>(
  items: T[],
  index: number,
  updater: (item: T) => T
): T[] {
  return items.map((item, i) => (i === index ? updater(item) : item));
}

export function removeAt<T>(items: T[], index: number): T[] {
  return items.filter((_, i) => i !== index);
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="space-y-0.5 flex-1">
      <label className="text-[9px] text-zinc-500 uppercase tracking-tighter block">
        {label}
      </label>
      {children}
    </div>
  );
}
