// Amicons (round line), inlined at build time. https://amicons.design
import x from "amicons/icons/round/line/x.svg?raw";
import left from "amicons/icons/round/line/chevron-small-left.svg?raw";
import right from "amicons/icons/round/line/chevron-small-right.svg?raw";
import copy from "amicons/icons/round/line/copy.svg?raw";
import check from "amicons/icons/round/line/check.svg?raw";
import notes from "amicons/icons/round/line/chat-bubbles.svg?raw";
import search from "amicons/icons/round/line/magnifying-glass.svg?raw";
import plus from "amicons/icons/round/line/plus.svg?raw";
import minus from "amicons/icons/round/line/minus.svg?raw";
import fit from "amicons/icons/round/line/arrows-down-left-up-right.svg?raw";
import external from "amicons/icons/round/line/arrow-from-square-up-right.svg?raw";
import bin from "amicons/icons/round/line/bin.svg?raw";
import pin from "amicons/icons/round/line/thumbtack.svg?raw";
import file from "amicons/icons/round/line/file.svg?raw";
import comment from "amicons/icons/round/line/chat-bubble.svg?raw";
import hand from "amicons/icons/round/line/hand.svg?raw";
import palette from "amicons/icons/round/line/palette.svg?raw";
import layers from "amicons/icons/round/line/layers.svg?raw";
import undo from "amicons/icons/round/line/arrow-rotate-ccw-up.svg?raw";
import eye from "amicons/icons/round/line/eye.svg?raw";
import text from "amicons/icons/round/line/text-i.svg?raw";
import droplet from "amicons/icons/round/line/droplet.svg?raw";
import select from "amicons/icons/round/line/navigation.svg?raw";
import desktop from "amicons/icons/round/line/desktop.svg?raw";
import smartphone from "amicons/icons/round/line/smartphone.svg?raw";
import share from "amicons/icons/round/line/arrow-from-bracket-up.svg?raw";
import back from "amicons/icons/round/line/arrow-left.svg?raw";
import forward from "amicons/icons/round/line/arrow-right.svg?raw";
import down from "amicons/icons/round/line/chevron-small-down.svg?raw";
import playSolid from "amicons/icons/round/solid/play.svg?raw";
import grid from "amicons/icons/round/line/grid-2x2.svg?raw";
import list from "amicons/icons/round/line/list.svg?raw";
import hash from "amicons/icons/round/line/hash.svg?raw";
import hexagon from "amicons/icons/round/line/hexagon.svg?raw";
import checkCircle from "amicons/icons/round/line/check-circle.svg?raw";
import question from "amicons/icons/round/line/question-circle.svg?raw";
// solid set, for the dock
import commentSolid from "amicons/icons/round/solid/chat-bubble.svg?raw";
import selectSolid from "amicons/icons/round/solid/navigation.svg?raw";
import handSolid from "amicons/icons/round/solid/hand.svg?raw";
import minusSolid from "amicons/icons/round/solid/minus.svg?raw";
import plusSolid from "amicons/icons/round/solid/plus.svg?raw";
import fitSolid from "amicons/icons/round/solid/arrows-down-left-up-right.svg?raw";

// not in the set: a ruler, for the measure tool
const rulerSolid = `<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" fill="none" viewBox="0 0 24 24"><path fill="currentColor" fill-rule="evenodd" d="M15.94 2.44a1.5 1.5 0 0 1 2.12 0l3.5 3.5a1.5 1.5 0 0 1 0 2.12l-13.5 13.5a1.5 1.5 0 0 1-2.12 0l-3.5-3.5a1.5 1.5 0 0 1 0-2.12zM14.7 6.8a.75.75 0 0 0-1.06 1.06l1.5 1.5a.75.75 0 1 0 1.06-1.06zm-3 3a.75.75 0 1 0-1.06 1.06l2.5 2.5a.75.75 0 1 0 1.06-1.06zm-3 3a.75.75 0 0 0-1.06 1.06l1.5 1.5a.75.75 0 1 0 1.06-1.06z" clip-rule="evenodd"/></svg>`;

const SVG = { rulerSolid, hash, hexagon, checkCircle, question, x, left, right, copy, check, notes, search, plus, minus, fit, external, bin, pin, file, comment, hand, palette, layers, undo, eye, text, droplet, select, commentSolid, selectSolid, handSolid, minusSolid, plusSolid, fitSolid, desktop, smartphone, share, back, forward, down, playSolid, grid, list };
export type IconName = keyof typeof SVG;

export function Icon({ name, size = 18, className }: { name: IconName; size?: number; className?: string }) {
  return (
    <span
      aria-hidden
      className={`icon ${className ?? ""}`}
      style={{ width: size, height: size, fontSize: size }}
      dangerouslySetInnerHTML={{ __html: SVG[name] }}
    />
  );
}
