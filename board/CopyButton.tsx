import { useState } from "react";
import { Icon } from "./icons";

type State = "idle" | "working" | "done" | "error";

/** Copies the prompt; the label crossfades (with a little blur) to say it worked. */
export function CopyButton({ count, onCopy }: { count: number; onCopy: () => Promise<string> }) {
  const [state, setState] = useState<State>("idle");
  const run = async () => {
    if (state === "working") return;
    setState("working");
    try {
      const text = await onCopy();
      await navigator.clipboard.writeText(text);
      setState("done");
    } catch { setState("error"); }
    setTimeout(() => setState("idle"), 1800);
  };
  return (
    <button className="primary" onClick={run} disabled={!count} data-state={state}>
      <span className="primary-content" key={state}>
        <Icon name={state === "done" ? "check" : "copy"} size={16} />
        {state === "done" ? "Copied" : state === "error" ? "Copy failed" : state === "working" ? "Preparing…" : `Copy prompt${count ? ` · ${count}` : ""}`}
      </span>
    </button>
  );
}
