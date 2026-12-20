import { useEffect, useState } from "react";
import { useCopy } from "../../i18n/locale";
import { GamePixelTooltip } from "./GamePixelTooltip";

type Props = { id: string; message: string; dismissed?: boolean };

export function DiegeticCoachmark(props: Props) {
  return <Hint key={props.id} {...props} />;
}

function Hint({ id, message, dismissed }: Props) {
  const copy = useCopy();
  const key = "pts-coachmark-seen-" + id;
  const [hidden, setHidden] = useState(() => {
    try {
      return Boolean(dismissed || localStorage.getItem(key));
    } catch {
      return Boolean(dismissed);
    }
  });
  const [closed, setClosed] = useState(false);
  // Undoing the first stroke must not bring the hint back.
  if (dismissed && !closed) setClosed(true);
  const leaving = dismissed || closed;

  useEffect(() => {
    if (!leaving) return;
    try {
      localStorage.setItem(key, "1");
    } catch {
      // Blocked storage must not prevent closing a hint.
    }
    if (hidden) return;
    const timer = window.setTimeout(() => setHidden(true), 180);
    return () => window.clearTimeout(timer);
  }, [key, leaving, hidden]);

  if (hidden) return null;
  return (
    <div className="coachmark" data-leaving={leaving}>
      <img src="/assets/ui/gus-portrait-2.png" width={28} height={28} alt="" />
      <span>{message}</span>
      <GamePixelTooltip title={copy.pickClose}>
        <button className="icon-remove" type="button" aria-label={copy.pickClose}
          onClick={() => setClosed(true)}>×</button>
      </GamePixelTooltip>
    </div>
  );
}
