import { useEffect } from 'react';
import type { ReactNode } from 'react';

interface DialogProps {
  /** id of the element that names the dialog (usually its heading). */
  labelledBy: string;
  /** When provided, Escape and a click on the backdrop dismiss the dialog. */
  onDismiss?: () => void;
  /** Tailwind max-width class for the panel. */
  widthClass?: string;
  header: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  /** Extra classes for the scrolling body (spacing, text size, ...). */
  bodyClassName?: string;
}

/**
 * Shared modal shell for the rules and hand-summary dialogs: ink backdrop,
 * thick-bordered paper panel capped to the dynamic viewport height, a fixed
 * header and optional footer, and a body that scrolls between them.
 */
export function Dialog({
  labelledBy,
  onDismiss,
  widthClass = 'max-w-lg',
  header,
  children,
  footer,
  bodyClassName = '',
}: DialogProps) {
  useEffect(() => {
    if (!onDismiss) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onDismiss();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onDismiss]);

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: clicking the backdrop is a pointer-only convenience; Escape also dismisses.
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/75 p-3 sm:p-6"
      onMouseDown={
        onDismiss
          ? (e) => {
              if (e.target === e.currentTarget) onDismiss();
            }
          : undefined
      }
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        className={`flex max-h-[calc(100dvh-1.5rem)] w-full flex-col overflow-hidden border-4 border-ink bg-cream text-ink ${widthClass}`}
      >
        <div className="shrink-0 border-b-4 border-ink bg-paper px-4 py-3 sm:px-6 sm:py-4">{header}</div>
        <div className={`min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6 ${bodyClassName}`}>
          {children}
        </div>
        {footer ? (
          <div className="shrink-0 border-t-4 border-ink bg-paper px-4 py-3 sm:px-6 sm:py-4">{footer}</div>
        ) : null}
      </div>
    </div>
  );
}
