import { useRef } from 'react';
import type { PlayOptionText } from '../game/labels';

interface OptionButtonProps {
  text: PlayOptionText;
  hot: boolean;
  /** Armed by the first touch tap: tap again (or use the Play button) to commit. */
  armed: boolean;
  /** Keycap shown on the highlighted action while keyboard input is active. */
  keyHint?: string | null;
  /** Receives the pointer type that activated the button ("touch", "mouse", ...). */
  onActivate: (pointerType: string) => void;
  onHoverStart: () => void;
  onHoverEnd: () => void;
}

/** One clickable action in the legal-play chooser. */
export function OptionButton({
  text,
  hot,
  armed,
  keyHint,
  onActivate,
  onHoverStart,
  onHoverEnd,
}: OptionButtonProps) {
  // Click events do not carry pointerType, so remember what pressed the button.
  const pointerType = useRef('mouse');

  return (
    <button
      type="button"
      onPointerDown={(e) => {
        pointerType.current = e.pointerType || 'mouse';
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') pointerType.current = 'keyboard';
      }}
      onClick={() => onActivate(pointerType.current)}
      onMouseEnter={onHoverStart}
      onMouseLeave={onHoverEnd}
      onFocus={onHoverStart}
      onBlur={onHoverEnd}
      className={`flex w-full shrink-0 flex-wrap items-baseline gap-x-2 gap-y-0.5 border-[3px] border-ink px-2.5 py-1.5 text-left leading-tight transition-colors active:translate-y-0.5 sm:w-auto sm:max-w-[22rem] ${
        armed
          ? 'bg-vermilion text-cream'
          : hot
            ? 'bg-mustard text-ink'
            : 'bg-cream text-ink hover:bg-mustard'
      }`}
    >
      <span className="font-hand text-[15px] font-bold sm:text-base">{text.verb}</span>
      <span
        className={`text-xs leading-snug ${
          armed ? 'text-cream' : hot ? 'text-ink' : 'text-muted'
        }`}
      >
        {text.detail}
      </span>
      {text.note && (
        <span className="border-2 border-ink bg-vermilion px-1.5 py-0.5 font-hand text-[10px] font-bold leading-none text-cream">
          {text.note}
        </span>
      )}
      {armed && (
        <span className="border-2 border-ink bg-cream px-1.5 py-0.5 font-hand text-[10px] font-bold leading-none text-ink">
          tap again
        </span>
      )}
      {keyHint && (
        <span className="keycap ml-auto self-center" aria-hidden="true">
          {keyHint}
        </span>
      )}
    </button>
  );
}
