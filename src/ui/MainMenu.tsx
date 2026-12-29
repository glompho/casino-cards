import { useEffect, useRef, useState } from 'react';
import { Dialog } from './Dialog';
import { RulesDialog } from './RulesDialog';
import { loadPrefs, type PlayMode, savePrefs } from './sound';

interface MainMenuProps {
  canContinue: boolean;
  canAbandon: boolean;
  onNewGame: () => void;
  onContinue: () => void;
  onAbandon: () => void;
}

const MENU_BUTTON =
  'w-full border-[3px] border-ink px-5 py-2.5 font-hand text-lg font-bold leading-6 transition-colors disabled:cursor-default disabled:border-line disabled:bg-paper disabled:text-muted disabled:hover:bg-paper';

/** Landing screen with the four centred menu actions. */
export function MainMenu({
  canContinue,
  canAbandon,
  onNewGame,
  onContinue,
  onAbandon,
}: MainMenuProps) {
  const [rulesOpen, setRulesOpen] = useState(false);
  const [confirmAbandon, setConfirmAbandon] = useState(false);
  const [playMode, setPlayMode] = useState<PlayMode>(() => loadPrefs().playMode);
  const keepRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (confirmAbandon) keepRef.current?.focus();
  }, [confirmAbandon]);

  const changePlayMode = (mode: PlayMode) => {
    setPlayMode(mode);
    const current = loadPrefs();
    savePrefs({ ...current, playMode: mode });
  };

  const confirmAbandonMatch = () => {
    setConfirmAbandon(false);
    onAbandon();
  };

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-paper px-4 py-10 text-ink">
      <main className="flex w-full max-w-[19rem] flex-col items-center text-center">
        <h1 className="font-hand text-6xl font-bold leading-none tracking-wide text-vermilion">
          CASINO
        </h1>
        <svg
          viewBox="0 0 160 10"
          className="mt-2 h-2 w-48"
          aria-hidden="true"
          preserveAspectRatio="none"
        >
          <path
            d="M2 6 C 26 1, 48 9, 72 5 S 122 8, 158 3"
            fill="none"
            stroke="var(--color-mustard)"
            strokeWidth="5"
            strokeLinecap="round"
          />
        </svg>
        <p className="mt-2 font-hand text-sm font-bold tracking-wider text-teal">
          capture · build · sweep
        </p>

        <nav aria-label="Main menu" className="mt-9 flex w-full flex-col items-center gap-3">
          <button
            type="button"
            onClick={onNewGame}
            className={`${MENU_BUTTON} bg-vermilion text-cream hover:bg-mustard hover:text-ink`}
          >
            New game
          </button>
          <button
            type="button"
            onClick={onContinue}
            disabled={!canContinue}
            className={`${MENU_BUTTON} bg-cream text-ink hover:bg-mustard`}
          >
            Continue
          </button>
          <button
            type="button"
            onClick={() => setConfirmAbandon(true)}
            disabled={!canAbandon}
            className={`${MENU_BUTTON} bg-cream text-vermilion hover:bg-vermilion hover:text-cream`}
          >
            Abandon
          </button>
          <button
            type="button"
            onClick={() => setRulesOpen(true)}
            className={`${MENU_BUTTON} bg-cream text-ink hover:bg-mustard`}
          >
            Rules
          </button>
        </nav>

        <div className="mt-6 w-full">
          <div className="flex items-center justify-between gap-2">
            <span className="font-hand text-sm font-bold text-ink">Play mode</span>
            <fieldset aria-label="Play mode" className="flex border-[3px] border-ink">
              <button
                type="button"
                aria-pressed={playMode === 'guided'}
                onClick={() => changePlayMode('guided')}
                className={`px-3 py-1 font-hand text-sm font-bold leading-5 transition-colors ${
                  playMode === 'guided'
                    ? 'bg-mustard text-ink'
                    : 'bg-cream text-muted hover:bg-paper hover:text-ink'
                }`}
              >
                Auto
              </button>
              <button
                type="button"
                aria-pressed={playMode === 'manual'}
                onClick={() => changePlayMode('manual')}
                className={`border-l-[3px] border-ink px-3 py-1 font-hand text-sm font-bold leading-5 transition-colors ${
                  playMode === 'manual'
                    ? 'bg-mustard text-ink'
                    : 'bg-cream text-muted hover:bg-paper hover:text-ink'
                }`}
              >
                Manual
              </button>
            </fieldset>
          </div>
          <p className="mt-1.5 text-left text-xs leading-snug text-muted">
            {playMode === 'guided'
              ? 'Auto lists every legal play and highlights hints.'
              : 'Manual shows only Trail, Take and Build — find what works yourself.'}
          </p>
        </div>

        <p className="mt-5 text-xs leading-relaxed text-muted">
          First to 21 points wins the match.
        </p>
      </main>

      <RulesDialog open={rulesOpen} onClose={() => setRulesOpen(false)} />

      {confirmAbandon && (
        <Dialog
          labelledBy="abandon-title"
          onDismiss={() => setConfirmAbandon(false)}
          widthClass="max-w-md"
          header={
            <h2 id="abandon-title" className="font-hand text-2xl font-bold leading-tight text-ink">
              Abandon this match?
            </h2>
          }
          footer={
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                ref={keepRef}
                type="button"
                onClick={() => setConfirmAbandon(false)}
                className="border-[3px] border-ink bg-cream px-4 py-2 font-hand text-base font-bold leading-5 text-ink hover:bg-mustard"
              >
                Keep match
              </button>
              <button
                type="button"
                onClick={confirmAbandonMatch}
                className="border-[3px] border-ink bg-vermilion px-5 py-2 font-hand text-base font-bold leading-5 text-cream hover:bg-mustard hover:text-ink"
              >
                Abandon match
              </button>
            </div>
          }
        >
          <p className="text-[15px] leading-relaxed text-ink">
            This will discard the current match and delete its auto-saved game. You will return to
            the main menu and start fresh next time.
          </p>
        </Dialog>
      )}
    </div>
  );
}
