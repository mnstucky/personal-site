import type { ReactNode } from 'react';

interface SectionCardProps {
  className?: string;
  children: ReactNode;
}

/** Standard recessed card container used across Cypher sheet and modal panels. */
export function SectionCard({ className = '', children }: SectionCardProps) {
  return (
    <div
      className={`p-3 rounded-lg bg-zinc-950/60 border border-zinc-800 space-y-2 ${className}`.trim()}
    >
      {children}
    </div>
  );
}

interface SectionHeadingProps {
  as?: 'h3' | 'h4' | 'p' | 'span' | 'label';
  htmlFor?: string;
  className?: string;
  children: ReactNode;
}

/** Standard uppercase micro-heading used for Cypher sheet and modal sections. */
export function SectionHeading({
  as = 'h3',
  htmlFor,
  className = '',
  children,
}: SectionHeadingProps) {
  const cls =
    `text-[10px] font-bold uppercase tracking-widest text-zinc-500 ${className}`.trim();
  if (as === 'h4') return <h4 className={cls}>{children}</h4>;
  if (as === 'p') return <p className={cls}>{children}</p>;
  if (as === 'span') return <span className={cls}>{children}</span>;
  if (as === 'label') {
    return (
      <label htmlFor={htmlFor} className={cls}>
        {children}
      </label>
    );
  }
  return <h3 className={cls}>{children}</h3>;
}
