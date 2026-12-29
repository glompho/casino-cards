import { useState } from 'react';
import { Board } from './ui/Board';
import { MainMenu } from './ui/MainMenu';
import { NewGameDialog } from './ui/NewGameDialog';
import { useGame } from './ui/useGame';

export default function App() {
  const {
    client,
    state,
    restored,
    canContinue,
    canAbandon,
    newGame,
    continueGame,
    abandonGame,
    markRestoredSeen,
  } = useGame();
  const [playing, setPlaying] = useState(false);
  const [confirmNewGame, setConfirmNewGame] = useState(false);

  const startNewGame = () => {
    setConfirmNewGame(false);
    newGame();
    setPlaying(true);
  };

  const handleNewGame = () => {
    if (canAbandon) setConfirmNewGame(true);
    else startNewGame();
  };

  const handleContinue = () => {
    if (continueGame()) setPlaying(true);
  };

  const handleAbandon = () => {
    abandonGame();
    setPlaying(false);
  };

  const handleMenu = () => {
    markRestoredSeen();
    setPlaying(false);
  };

  if (!playing) {
    return (
      <>
        <MainMenu
          canContinue={canContinue}
          canAbandon={canAbandon}
          onNewGame={handleNewGame}
          onContinue={handleContinue}
          onAbandon={handleAbandon}
        />
        <NewGameDialog
          open={confirmNewGame}
          keepLabel="Cancel"
          onKeepPlaying={() => setConfirmNewGame(false)}
          onConfirm={startNewGame}
        />
      </>
    );
  }

  if (!state || !client) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-paper text-ink">
        <div className="border-4 border-ink bg-cream px-8 py-6 text-center">
          <h1 className="font-hand text-4xl font-bold leading-none tracking-wide text-vermilion">CASINO</h1>
          <p className="mt-2 font-hand text-sm font-bold text-muted">Shuffling the deck…</p>
        </div>
      </div>
    );
  }

  return (
    <Board
      state={state}
      client={client}
      restored={restored}
      onNewGame={newGame}
      onMenu={handleMenu}
    />
  );
}
