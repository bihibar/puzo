import { useState } from "react";
import { Icon } from "./icons";

type State = "idle" | "working" | "done" | "error";

/** Safari only allows a clipboard write inside the click itself, so call this before any await and
 *  hand it a promise of the text instead of writing after the wait. */
export async function copyText(text: Promise<string>) {
  try { await navigator.clipboard.write([new ClipboardItem({ "text/plain": text.then((t) => new Blob([t], { type: "text/plain" })) })]); }
  catch { await navigator.clipboard.writeText(await text); }
}

/** Copies the prompt; the label crossfades (with a little blur) to say it worked. */
export function CopyButton({ count, onCopy, quiet }: { count: number; onCopy: () => Promise<string>; quiet?: boolean }) {
  const [state, setState] = useState<State>("idle");
  const run = async () => {
    if (state === "working") return;
    setState("working");
    try {
      // building the prompt takes a moment (crops are saved first)
      await copyText(onCopy());
      setState("done");
    } catch { setState("error"); }
    setTimeout(() => setState("idle"), 1800);
  };
  const label = state === "done" ? "Copied" : state === "error" ? "Copy failed" : state === "working" ? "Preparing…" : "Copy prompt";
  // next to "Start changes" this is the quiet option: just the icon
  if (quiet) return (
    <button className="icon-button" onClick={run} disabled={!count} data-state={state} aria-label={label} title="Copy the changes as a prompt for another agent">
      <span className="primary-content" key={state}><Icon name={state === "done" ? "check" : "copy"} size={16} /></span>
    </button>
  );
  return (
    <button className="primary" onClick={run} disabled={!count} data-state={state} aria-live="polite">
      <span className="primary-content" key={state}><Icon name={state === "done" ? "check" : "copy"} size={15} />{label}</span>
    </button>
  );
}
