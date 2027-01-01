'use client';

import { useEffect, useRef, type ReactNode } from 'react';

interface ModalShellProps {
  onClose: () => void;
  ariaLabel?: string;
  ariaLabelledBy?: string;
  backdropClassName?: string;
  children: ReactNode;
}

const DEFAULT_BACKDROP_CLS =
  'fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-3';

/**
 * Shared accessible modal backdrop with role="dialog", aria-modal="true",
 * backdrop click-to-close, and Escape key handling.
 */
export function ModalShell({
  onClose,
  ariaLabel,
  ariaLabelledBy,
  backdropClassName = DEFAULT_BACKDROP_CLS,
  children,
}: ModalShellProps) {
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  return (
    <div
      className={backdropClassName}
      role="dialog"
      aria-modal="true"
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledBy}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      {children}
    </div>
  );
}
