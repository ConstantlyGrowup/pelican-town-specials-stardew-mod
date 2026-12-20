import { useCopy } from "../../i18n/locale";
import type { MenuTemplateView } from "./menuDraft";
import { CANVAS_HEIGHT, CANVAS_WIDTH } from "./menuLayout";

/** A small pixel endpaper: one star over a row of seeds. */
const ORNAMENT = [
  "..........#..........",
  ".........###.........",
  ".........###.........",
  "........#####........",
  "...###############...",
  "....#############....",
  "......#########......",
  ".......#######.......",
  "......#########......",
  "......####.####......",
  ".....###.....###.....",
  ".....#.........#.....",
  ".....................",
  "#..#..#..###..#..#..#",
];

const ORNAMENT_PATH = ORNAMENT.flatMap((row, y) =>
  [...row.matchAll(/#+/g)].map((run) => `M${run.index} ${y}h${run[0].length}v1h-${run[0].length}z`),
).join("");

/**
 * The right-hand side of a book whose page count is odd (Tech Pack T9D): the
 * same paper, faded, with no dishes on it. It is not a menu page, so cards
 * cannot be dropped here; the button makes it one.
 */
export function MenuFacingPage({
  template,
  nextPage,
  onAddPage,
}: {
  template: MenuTemplateView;
  /** 1-based number of the page the button would add; null when the menu is full. */
  nextPage: number | null;
  onAddPage: () => void;
}) {
  const copy = useCopy();
  return (
    <div
      className="menu-canvas-frame menu-facing"
      role="group"
      aria-label={copy.menuFacingPage}
      style={{
        aspectRatio: `${CANVAS_WIDTH} / ${CANVAS_HEIGHT}`,
        backgroundColor: template.cardBackgroundColor,
        color: template.primaryTextColor,
      }}
    >
      <div className="menu-facing__paper" style={{ backgroundImage: `url(${template.paperUrl})` }} />
      <div className="menu-facing__content">
        <svg
          className="menu-facing__ornament"
          viewBox={`0 0 ${ORNAMENT[0].length} ${ORNAMENT.length}`}
          shapeRendering="crispEdges"
          style={{ color: template.secondaryTextColor }}
          aria-hidden="true"
        >
          <path d={ORNAMENT_PATH} fill="currentColor" />
        </svg>
        {nextPage !== null && (
          <button className="menu-facing__add" type="button" onClick={onAddPage}>
            {copy.menuAddFacingPage.replace("{page}", String(nextPage))}
          </button>
        )}
      </div>
    </div>
  );
}
