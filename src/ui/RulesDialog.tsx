import { SCORE_POINTS } from '../game/cards';
import { Dialog } from './Dialog';

interface RulesDialogProps {
  open: boolean;
  onClose: () => void;
}

const SCORING_ROWS: { value: number; label: string }[] = [
  { value: SCORE_POINTS.mostCards, label: 'for most cards' },
  { value: SCORE_POINTS.mostSpades, label: 'for most spades' },
  { value: SCORE_POINTS.ace, label: 'for each ace' },
  { value: SCORE_POINTS.bigCasino, label: 'for the 10♦ (Big Casino)' },
  { value: SCORE_POINTS.littleCasino, label: 'for the 2♠ (Little Casino)' },
  { value: SCORE_POINTS.sweep, label: 'for each sweep' },
];

export function RulesDialog({ open, onClose }: RulesDialogProps) {
  if (!open) return null;

  return (
    <Dialog
      labelledBy="rules-title"
      onDismiss={onClose}
      widthClass="max-w-2xl"
      bodyClassName="space-y-5 text-[15px] leading-relaxed sm:py-5"
      header={
        <div className="flex items-center justify-between gap-2">
          <h2 id="rules-title" className="font-hand text-2xl font-bold leading-tight text-ink">
            How to play Casino
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 border-[3px] border-ink bg-cream px-3 py-1 font-hand text-sm font-bold leading-5 text-ink hover:bg-mustard"
          >
            Close
          </button>
        </div>
      }
    >
      <section>
        <p>
          Casino (Cassino) is a fishing game for two players with a standard 52-card pack. This version gives
          every card a numerical value, with three cards worth more while they are played from your hand.
          Capture valuable cards from the table and build melds to take more on a later turn. First to{' '}
          <strong className="font-bold text-vermilion">21 points</strong> wins.
        </p>
        <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 border-[3px] border-ink bg-paper p-3 text-sm sm:grid-cols-4">
          <div>
            <span className="font-bold text-ink">2–10</span>
            <span className="text-muted"> · pip value</span>
          </div>
          <div>
            <span className="font-bold text-ink">Jack</span>
            <span className="text-muted"> · 11</span>
          </div>
          <div>
            <span className="font-bold text-ink">Queen</span>
            <span className="text-muted"> · 12</span>
          </div>
          <div>
            <span className="font-bold text-ink">King</span>
            <span className="text-muted"> · 13</span>
          </div>
          <div className="col-span-2">
            <span className="font-bold text-vermilion">Ace</span>
            <span className="text-muted"> · 14 in hand, 1 on the table</span>
          </div>
          <div className="col-span-2">
            <span className="font-bold text-vermilion">2♠</span>
            <span className="text-muted"> · 15 in hand, 2 on the table</span>
          </div>
          <div className="col-span-2">
            <span className="font-bold text-vermilion">10♦</span>
            <span className="text-muted"> · 16 in hand, 10 on the table</span>
          </div>
        </div>
        <p className="mt-2 text-sm text-muted">
          A card you play keeps its <em>in-hand</em> value for the whole play — capturing, building, adding a
          group or raising. Only once a card is trailed does it lie on the table at its lower table value (ace
          1, 2♠ 2, 10♦ 10).
        </p>
      </section>

      <section>
        <h3 className="mb-1.5 w-fit border-b-[3px] border-mustard pb-0.5 font-hand text-xl font-bold leading-tight text-ink">
          The deal
        </h3>
        <p>
          Each hand is played with a fresh 52-card deck. Both players get four cards and four cards are dealt
          face up to the table. After both players have played their four cards, four more are dealt to each
          (but none to the table), until the deck is empty — six deals in all. The non-dealer leads; the deal
          alternates each hand.
        </p>
      </section>

      <section>
        <h3 className="mb-1.5 w-fit border-b-[3px] border-mustard pb-0.5 font-hand text-xl font-bold leading-tight text-ink">
          On your turn: play one card
        </h3>
        <ul className="list-disc space-y-2 pl-5 marker:text-vermilion">
          <li>
            <strong className="font-bold text-ink">Capture.</strong> Take table cards with the card you play,
            all at once: any loose card of the same value, any groups of loose cards that add up to its value,
            and any build of its value. The played card counts its in-hand value; loose table cards count
            their table values (2–10 pips, J 11, Q 12, K 13, A 1, 2♠ 2, 10♦ 10). So a king (13) can take a 10
            + 3, a queen + ace (12 + 1), and another king together; a queen (12) can take a jack + ace (11 +
            1). A played ace is worth 14 and takes 14-groups such as king + ace or queen + 2 (it cannot take
            a lone table ace). A played 2♠ is worth 15 and takes 15-groups such as king + 2, queen + 3 or 9 +
            6. A played 10♦ is worth 16 and takes 16-groups such as king + 3, queen + 4 or 9 + 7. Taking less
            than you could is allowed.
          </li>
          <li>
            <strong className="font-bold text-ink">Build.</strong> Any card can build. Combine a card from
            your hand with one or more loose table cards to form a build: a <em>single</em> build is one group
            of cards summing to the announced value V; a <em>multiple</em> build has two or more groups that
            each sum to V. The played card counts its in-hand value (ace 14, 2♠ 15, 10♦ 16); loose table cards
            count their table values. An ace therefore cannot be used as a 1 in a build — it counts 14 until
            it is trailed. V runs from 2 to 16, and you must still hold a card of value V to capture the build
            later: 2–10 by number, a jack for 11, a queen for 12, a king for 13, an ace for 14, 2♠ for 15 and
            10♦ for 16. A build can only be captured as a whole, by a card of its value. (10♦ cannot start,
            join or raise a build, since no second 16-value card exists to reserve.)
          </li>
          <li>
            <strong className="font-bold text-ink">Add to a build.</strong> Play a card onto any build,
            provided you then hold a card matching the build's resulting value. There are two ways:
            <ul className="mt-1 list-[circle] space-y-1 pl-5 marker:text-teal">
              <li>
                <em>Add a group:</em> the played card (at its in-hand value: ace 14, 2♠ 15, 10♦ 16), together
                with any loose helper cards (at their table values), forms one or more new groups equal to
                the build's current value. The build becomes multiple. For example, a played ace is itself a
                14-group on a 14-build, and ace + loose ace makes a 15-group on a 15-build.
              </li>
              <li>
                <em>Raise:</em> on a single build <strong className="font-bold text-ink">owned by the
                opponent</strong> only — you may never raise your own build — add the played card's in-hand
                value to the build's value: an ace adds 14, 2♠ adds 15, 10♦ adds 16, a king 13, and so on, up
                to a maximum of 16. You become the build's new owner. Loose cards may join only as complete
                groups equal to the new value, and at most one existing single build worth the new value that
                is not yours may be folded in. A build that is already multiple can never be raised or folded
                in. For example, a single 2-build + a king makes 15 (holding 2♠); a single 2-build + an ace
                makes 16 (holding 10♦). With nothing folded in the raised build stays single; with anything
                folded in it becomes multiple. A build you own is a promise to capture it at its announced
                value — you can add matching groups to it, but never turn it into a bigger build.
              </li>
            </ul>
          </li>
          <li>
            <strong className="font-bold text-ink">Trail.</strong> Play any card face up to the table without
            capturing or building. A trailed ace counts 1, a trailed 2♠ counts 2 and a trailed 10♦ counts 10
            from then on. You may trail even if you could capture, but you may <em>not</em> trail on a turn
            when you were the last player to add to a build that is still on the table.
          </li>
        </ul>
      </section>

      <section>
        <h3 className="mb-1.5 w-fit border-b-[3px] border-mustard pb-0.5 font-hand text-xl font-bold leading-tight text-ink">
          Builds and your reserved card
        </h3>
        <p>
          If you were the last player to add to a build, you must still hold a matching card at the end of
          each of your plays — an ace for a 14-build, 2♠ for a 15-build, 10♦ for a 16-build, a king for 13, a
          queen for 12, a jack for 11, or a card of that number. One matching card covers any number of builds
          worth that value. If a build or add would leave you without a matching card for a build you own, the
          play is illegal. Your claim on a build lasts until someone else adds to it, or steals it by capturing
          it with a matching card on their turn.
        </p>
      </section>

      <section>
        <h3 className="mb-1.5 w-fit border-b-[3px] border-mustard pb-0.5 font-hand text-xl font-bold leading-tight text-ink">
          End of the hand and scoring
        </h3>
        <p>
          When the last card has been played, the player who made the most recent capture also takes any
          cards left on the table (the <em>residue</em>; this never counts as a sweep). Then the hand is
          scored:
        </p>
        <ul className="mt-2 grid list-none grid-cols-1 gap-x-6 gap-y-1 pl-0 sm:grid-cols-2">
          {SCORING_ROWS.map((row) => (
            <li key={row.label}>
              <span className="font-hand font-bold text-vermilion">{row.value}</span> {row.label}
            </li>
          ))}
        </ul>
        <p className="mt-2">
          A <em>sweep</em> is a capture that takes every card on the table. Ties for most cards or most spades
          score nothing for either player. The first player to reach 21 or more wins the match; if both pass
          21 in the same hand, the higher total wins, and equal totals mean another hand is played.
        </p>
      </section>
    </Dialog>
  );
}
