import { GamePixelTooltip } from "./GamePixelTooltip";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { useCopy } from "../../i18n/locale";

type PixelModalProps = {
  title: string;
  description?: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  /** Extra class on the dialog, e.g. a wider stage. */
  className?: string;
};

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** A small, keyboard-safe modal with the same hard-edged paper treatment as the app panels. */
export function PixelModal({
  title,
  description,
  onClose,
  children,
  footer,
  className,
}: PixelModalProps) {
  const copy = useCopy();
  const titleId = useId();
  const descriptionId = useId();
  const modalRef = useRef<HTMLDivElement>(null);
  const previousActiveElement = useRef<HTMLElement | null>(null);

  useEffect(() => {
    previousActiveElement.current = document.activeElement as HTMLElement | null;
    const modal = modalRef.current;
    // Tech Pack T7C: start in the body (e.g. a search box) or on the dialog
    // itself, never on the header's close button, so its "close" hover card
    // does not pop up as soon as the modal opens. Tab still reaches it.
    const body = modal?.querySelector<HTMLElement>(".pixel-modal__body");
    const focusable = body?.querySelector<HTMLElement>(FOCUSABLE_SELECTOR);
    (focusable ?? modal)?.focus();

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== "Tab" || !modal) {
        return;
      }
      const elements = Array.from(
        modal.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
      );
      if (elements.length === 0) {
        event.preventDefault();
        modal.focus();
        return;
      }
      const first = elements[0];
      const last = elements[elements.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      previousActiveElement.current?.focus();
    };
  }, [onClose]);

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={modalRef}
        className={`pixel-modal${className ? ` ${className}` : ""}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        tabIndex={-1}
      >
        <div className="pixel-modal__header">
          <div>
            <h2 id={titleId}>{title}</h2>
          </div>
          <GamePixelTooltip title={copy.pickClose}>
            <button
              className="btn pixel-modal__close"
              type="button"
              onClick={onClose}
              aria-label={copy.pickClose}
            >
              ×
            </button>
          </GamePixelTooltip>
        </div>
        {description && (
          <p id={descriptionId} className="pixel-modal__description">
            {description}
          </p>
        )}
        <div className="pixel-modal__body">{children}</div>
        {footer && <div className="pixel-modal__footer">{footer}</div>}
      </div>
    </div>
  );
}
