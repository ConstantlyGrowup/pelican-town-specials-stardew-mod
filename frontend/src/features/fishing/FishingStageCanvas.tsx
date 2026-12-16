import { useEffect, useRef, useState, type RefObject } from "react";
import { CANVAS_HEIGHT, CANVAS_WIDTH } from "./fishingRenderer";
import type { FishingSession } from "./useFishingSession";

/** The hero stage scales by whole pixels only, up to 3× (1104 × 288). */
export const HERO_MAX_SCALE = 3;

type FishingStageCanvasProps = {
  session: Pick<FishingSession, "game" | "canvasRef" | "onStagePointerDown" | "release">;
  label: string;
  variant?: "compact" | "hero";
};

function useWholePixelScale(enabled: boolean, host: RefObject<HTMLDivElement | null>): number {
  const [scale, setScale] = useState(HERO_MAX_SCALE);
  useEffect(() => {
    const element = host.current;
    if (!enabled || !element || typeof ResizeObserver === "undefined") {
      return;
    }
    const measure = () => {
      // The parent's content box, minus this frame's own border.
      const parent = element.parentElement ?? element;
      const styles = window.getComputedStyle(parent);
      const frame = element.offsetWidth - element.clientWidth;
      const room =
        parent.clientWidth - parseFloat(styles.paddingLeft || "0") - parseFloat(styles.paddingRight || "0") - frame;
      setScale(Math.max(1, Math.min(HERO_MAX_SCALE, Math.floor(room / CANVAS_WIDTH))));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element.parentElement ?? element);
    return () => observer.disconnect();
  }, [enabled, host]);
  return scale;
}

/**
 * The shared pixel river (Tech Pack T6A2): a 368 × 96 canvas inside an
 * accessible press target. `compact` sits in the Ask Gus waiting corner;
 * `hero` frames it in walnut at a whole-pixel scale for the Fishing Break.
 */
export function FishingStageCanvas({ session, label, variant = "compact" }: FishingStageCanvasProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const hero = variant === "hero";
  const scale = useWholePixelScale(hero, hostRef);
  const size = hero ? { width: CANVAS_WIDTH * scale, height: CANVAS_HEIGHT * scale } : undefined;

  return (
    <div
      ref={hostRef}
      className={`fishing-stage${hero ? " fishing-stage--hero" : ""}`}
      role="button"
      tabIndex={0}
      aria-label={label}
      data-phase={session.game.phase}
      data-scale={hero ? scale : undefined}
      onPointerDown={session.onStagePointerDown}
      onPointerUp={session.release}
      onPointerCancel={session.release}
      onContextMenu={(event) => event.preventDefault()}
    >
      <canvas ref={session.canvasRef} width={CANVAS_WIDTH} height={CANVAS_HEIGHT} style={size} />
    </div>
  );
}
