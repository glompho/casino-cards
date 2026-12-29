import { useEffect, useRef } from 'react';
import { Dialog } from './Dialog';

interface NewGameDialogProps {
  open: boolean;
  onKeepPlaying: () => void;
  onConfirm: () => void;
  /** Label for the cancel/back button (defaults to Keep playing). */
  keepLabel?: string;
}

/** Guard against abandoning a match that is already underway. */
export function NewGameDialog({
  open,
  onKeepPlaying,
  onConfirm,
  keepLabel = 'Keep playing',
}: NewGameDialogProps) {
  const keepRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (open) keepRef.current?.focus();
  }, [open]);

  if (!open) return null;

  return (
    <Dialog
      labelledBy="new-game-title"
      onDismiss={onKeepPlaying}
      widthClass="max-w-md"
      header={
        <h2 id="new-game-title" className="font-hand text-2xl font-bold leading-tight text-ink">
          Start a new game?
        </h2>
      }
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button
            ref={keepRef}
            type="button"
            onClick={onKeepPlaying}
            className="border-[3px] border-ink bg-cream px-4 py-2 font-hand text-base font-bold leading-5 text-ink hover:bg-mustard"
          >
            {keepLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="border-[3px] border-ink bg-vermilion px-5 py-2 font-hand text-base font-bold leading-5 text-cream hover:bg-mustard hover:text-ink"
          >
            Start new game
          </button>
        </div>
      }
    >
      <p className="text-[15px] leading-relaxed text-ink">
        This will abandon your current match and replace the auto-saved game with a fresh deal.
      </p>
    </Dialog>
  );
}
