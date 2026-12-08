import { useMemo, useState } from "react";
import { Icon } from "./icons";
import { useScopedSwatches } from "./ColorPicker";
import { Field } from "./Inspector";
import { Specimen, fieldKind } from "./tokenUi";
import { KIND_LABEL, type Token, type Tweaks } from "./tweaks";

/** Figma's variable picker: switch this element to another token of the same kind, or change the
 *  current token's value on every screen. */
export function TokenPicker({ candidates, current, tweaks, onSwitch, onEdit, scope }: {
  candidates: Token[]; current?: Token; tweaks: Tweaks; scope?: Element | null;
  onSwitch: (t: Token) => void; onEdit: (name: string, value: string) => void;
}) {
  const [q, setQ] = useState("");
  const local = new Map(useScopedSwatches(scope).map((s) => [s.name, s]));
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return candidates.filter((t) => !s || t.name.includes(s) || t.resolved.toLowerCase().includes(s));
  }, [candidates, q]);
  const edit = current ? tweaks.tokens[current.name] : undefined;
  return (
    <div className="tp">
      {current && (
        <section className="tp-current">
          <div className="tp-title"><Specimen t={current} value={edit?.to} small /><strong>{current.name.slice(2)}</strong></div>
          <Field kind={fieldKind(current.kind)} label={current.name} preview={current.resolved}
            value={edit?.to ?? current.resolved} onCommit={(v) => onEdit(current.name, v)} />
          <p className="tp-note">Changes it on every screen · used {current.uses}×{edit && <> · <button className="link" onClick={() => onEdit(current.name, edit.from)}>Reset</button></>}</p>
        </section>
      )}
      <label className="tp-search">
        <Icon name="search" size={14} />
        <input autoFocus={!current} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.stopPropagation()}
          placeholder={`Switch to another ${candidates[0] ? KIND_LABEL[candidates[0].kind].toLowerCase().replace(/s$/, "") : "token"}`} aria-label="Find a token" />
      </label>
      <ul className="tp-list" role="listbox" aria-label="Tokens">
        {list.map((t) => {
          const to = tweaks.tokens[t.name]?.to;
          const ref = (to ?? t.value).match(/^var\((--[\w-]+)\)$/)?.[1];
          const sw = local.get(t.name);
          const here = sw?.here ? " · here" : "";
          const r = sw?.here ? sw.ref : ref;
          const v = (r ? `→ ${r.replace(/^--(color-)?/, "")}` : to ?? sw?.value ?? t.resolved) + here;
          return (
            <li key={t.name}>
              <button role="option" aria-selected={t.name === current?.name} className="tp-row" onClick={() => onSwitch(t)}>
                <Specimen t={t} value={tweaks.tokens[t.name]?.to ?? local.get(t.name)?.value} small />
                <span className="tp-name">{t.name.slice(2)}</span>
                <span className="tp-value">{v}</span>
                {t.name === current?.name && <Icon name="check" size={14} />}
              </button>
            </li>
          );
        })}
        {!list.length && <li className="tp-empty">No tokens match</li>}
      </ul>
    </div>
  );
}
