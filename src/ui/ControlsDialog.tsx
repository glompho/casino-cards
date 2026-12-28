import { Dialog } from './Dialog';

interface ControlsDialogProps {
  open: boolean;
  onClose: () => void;
}

const KEYBOARD_CONTROLS: [string, string][] = [
  ['1–4', 'Pick or unpick a card in your hand'],
  ['Enter', 'Play the highlighted action'],
  ['Esc', 'Cancel the selection or close a dialog'],
  ['?', 'Open this controls sheet'],
];

const POINTER_CONTROLS: [string, string][] = [
  ['Click', 'Click a card, then click an action to play it. Hover an action to preview its targets.'],
  [
    'Drag',
    'Drag a hand card onto a highlighted table card to play that capture, build or add. Drop on the empty table to trail, or to open the options when trailing is barred.',
  ],
  ['Touch', 'Tap a card, then tap an action once to arm it. Tap it again or press Play to commit.'],
];

/** Compact controls and gestures cheat sheet, opened from the ? button or key. */
export function ControlsDialog({ open, onClose }: ControlsDialogProps) {
  if (!open) return null;

  return (
    <Dialog
      labelledBy="controls-title"
      onDismiss={onClose}
      widthClass="max-w-lg"
      bodyClassName="space-y-4 text-sm leading-relaxed"
      header={
        <div className="flex items-center justify-between gap-2">
          <h2 id="controls-title" className="font-hand text-2xl font-bold leading-tight text-ink">
            Controls &amp; shortcuts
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
        <h3 className="w-fit border-b-[3px] border-mustard pb-0.5 font-hand text-lg font-bold leading-tight text-ink">
          Keyboard
        </h3>
        <dl className="mt-2 space-y-1.5">
          {KEYBOARD_CONTROLS.map(([keys, text]) => (
            <div key={keys} className="flex items-baseline gap-2.5">
              <dt className="shrink-0">
                <span className="keycap">{keys}</span>
              </dt>
              <dd>{text}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section>
        <h3 className="w-fit border-b-[3px] border-mustard pb-0.5 font-hand text-lg font-bold leading-tight text-ink">
          Mouse, drag &amp; touch
        </h3>
        <dl className="mt-2 space-y-1.5">
          {POINTER_CONTROLS.map(([label, text]) => (
            <div key={label} className="flex items-baseline gap-2.5">
              <dt className="w-11 shrink-0 font-hand font-bold text-ink">{label}</dt>
              <dd>{text}</dd>
            </div>
          ))}
        </dl>
      </section>

      <p className="border-2 border-ink bg-paper px-3 py-2 text-xs leading-relaxed text-ink">
        Your match auto-saves after every move, so a refresh returns you to the same table.
      </p>
    </Dialog>
  );
}
