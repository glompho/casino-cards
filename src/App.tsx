import { Board } from './ui/Board';
import { useGame } from './ui/useGame';

export default function App() {
  const { client, state, newGame, restored } = useGame();

  if (!state) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-paper text-ink">
        <div className="border-4 border-ink bg-cream px-8 py-6 text-center">
          <h1 className="font-hand text-4xl font-bold leading-none tracking-wide text-vermilion">CASINO</h1>
          <p className="mt-2 font-hand text-sm font-bold text-muted">Shuffling the deck…</p>
        </div>
      </div>
    );
  }

  return <Board state={state} client={client} onNewGame={newGame} restored={restored} />;
}
