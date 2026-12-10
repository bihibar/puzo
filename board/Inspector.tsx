import { useEffect, useMemo, useRef, useState } from "react";
import { ColorPicker } from "./ColorPicker";
import { Icon } from "./icons";
import { Popover } from "./Popover";
import { TokenPicker } from "./TokenPicker";
import { STATE_LABEL, type StateId } from "./states";
import { variantsFor, type VariantEdit } from "./variants";
import { labelOf, matchTokens, nudge, PROPS, readProp, readable, type PropKind, type Token, type Tweaks } from "./tweaks";

type Props = {
  el: Element; screenId: string; screenName: string; tokens: Token[]; tweaks: Tweaks; edited: Record<string, unknown>; rev: number;
  onProp: (prop: string, value: string, token?: string) => void;
  onToken: (name: string, value: string) => void;
  onVariant: (root: Element, axis: string, edit: VariantEdit) => void;
  onReset: () => void; onClose: () => void; onSelect: (el: Element) => void;
  component: Element; states: StateId[]; state: StateId; onState: (s: StateId) => void;
};

/** The selected element's styles, Figma's right panel style. Each value edits this element only;
 *  where the value comes from a design token, the token can be opened and changed everywhere. */
export function Inspector({ el, screenId, screenName, tokens, tweaks, edited, rev, onProp, onToken, onVariant, onReset, onClose, onSelect, component, states, state, onState }: Props) {
  const html = el as HTMLElement;
  const { label, text } = labelOf(el);
  const matches = useMemo(() => (tokens.length ? matchTokens(html, tokens) : {}), [html, tokens, rev]); // eslint-disable-line react-hooks/exhaustive-deps
  const [open, setOpen] = useState<{ prop: string; anchor: HTMLElement } | null>(null);
  useEffect(() => setOpen(null), [el]);
  const byName = useMemo(() => new Map(tokens.map((t) => [t.name, t])), [tokens]);
  const r = html.getBoundingClientRect();
  const parents: Element[] = [];
  for (let a = el.parentElement; a && a.tagName !== "HTML" && parents.length < 3; a = a.parentElement) parents.unshift(a);
  const comp = useMemo(() => variantsFor(el), [el, rev, tweaks]); // eslint-disable-line react-hooks/exhaustive-deps
  const original = comp ? tweaks.elements.find((t) => t.variants && t.screenId === screenId && !t.state && el.ownerDocument.querySelector(t.selector) === comp.root)?.variants ?? {} : {};

  return (
    <section className="inspector" aria-label="Selected element">
      <header className="inspector-head">
        <div className="inspector-title">
          {parents.length > 0 && (
            <nav className="crumbs" aria-label="Inside">
              {parents.map((a, i) => <button key={i} onClick={() => onSelect(a)} title="Select this parent (Shift+Enter goes up one)">{a.tagName.toLowerCase()}</button>)}
            </nav>
          )}
          <div className="inspector-name">
            <code className="inspector-tag">{label}</code>
            {text && <span className="inspector-text" title={text}>{text}</span>}
          </div>
          <span className="inspector-where">{screenName} · {Math.round(r.width)} × {Math.round(r.height)}</span>
        </div>
        <button className="icon-button small" onClick={onClose} aria-label="Deselect" title="Deselect (Esc)"><Icon name="x" size={16} /></button>
      </header>
      <section className="inspector-state" aria-label="Component state">
        <div className="inspector-state-head">
          <h3>State</h3>
          {component !== el && <span title="States apply to the component this element belongs to">{labelOf(component).label}{labelOf(component).text ? ` · ${labelOf(component).text}` : ""}</span>}
        </div>
        <div className="states seg" role="radiogroup" aria-label="Force a state">
          {states.map((s) => (
            <button key={s} role="radio" aria-checked={state === s} className="state" onClick={() => onState(s)}>{STATE_LABEL[s]}</button>
          ))}
        </div>
        {state !== "default" && <p className="inspector-state-note">Changes below apply {STATE_LABEL[state].toLowerCase()} only</p>}
      </section>
      {comp && (
        <section className="inspector-variants" aria-label="Component props">
          <div className="inspector-state-head">
            <h3>{comp.name}</h3>
            {Object.keys(original).length > 0 && <span>{Object.keys(original).length} changed</span>}
          </div>
          {comp.axes.map((a) => {
            const changed = a.name in original;
            const set = (to: string | null) => onVariant(comp.root, a.name, { kind: a.kind, key: a.key, from: a.current, to });
            return (
              <div key={a.name} className="prop-row variant-row" data-changed={changed || undefined}>
                <label htmlFor={`v-${a.name}`}>{a.name}</label>
                {a.flag ? (
                  <button id={`v-${a.name}`} role="switch" aria-checked={a.current !== null} className="switch"
                    onClick={() => set(a.current ? null : a.options[0])}><span /></button>
                ) : (
                  <select id={`v-${a.name}`} className="field-select" value={a.current ?? ""} onChange={(e) => set(e.target.value || null)}>
                    {(a.current === null || a.kind === "class") && <option value="">{a.current === null ? "Default" : "None"}</option>}
                    {a.options.map((o) => <option key={o} value={o}>{o}</option>)}
                  </select>
                )}
                {changed && <span className="variant-was" title="Captured value">was {original[a.name].from ?? "none"}</span>}
              </div>
            );
          })}
        </section>
      )}
      <div className="inspector-body">
        {PROPS.map((g) => {
          const rows = g.rows.map((row) => ({ row, value: readProp(html, row.prop) })).filter((x) => x.value);
          if (!rows.length) return null;
          return (
            <section key={g.title} className="inspector-group">
              <h3>{g.title}</h3>
              {rows.map(({ row, value }) => {
                // once edited the value no longer matches, so fall back to the token it came from
                const tokName = matches[row.prop] ?? (edited[row.prop] as { token?: string } | undefined)?.token;
                const tok = tokName ? byName.get(tokName) : undefined;
                const tokenEdit = tok ? tweaks.tokens[tok.name] : undefined;
                return (
                  <div key={row.prop} className="prop-row" data-bound={(row.tokens && !!tok) || undefined}>
                    <span className="prop-label">{row.label}{edited[row.prop] ? <span className="dot" title="Changed on this element" /> : null}</span>
                    <Field kind={row.kind} label={row.label} preview={value} scope={el}
                      // a token picked here reads as var(--token), so the link shows and the swatch highlights
                      value={/^var\(/.test((edited[row.prop] as { to?: string } | undefined)?.to ?? "") ? (edited[row.prop] as { to: string }).to : value}
                      onCommit={(v) => onProp(row.prop, v, tok?.name)} />
                    {/* the token sits beside the value, the way Figma shows a variable */}
                    {row.tokens && (tok ? (
                      <button className="token-chip" data-open={open?.prop === row.prop || undefined} data-edited={!!tokenEdit || undefined}
                        onClick={(e) => { const t = e.currentTarget; setOpen((o) => (o?.prop === row.prop ? null : { prop: row.prop, anchor: t })); }}
                        aria-expanded={open?.prop === row.prop} title={`${tok.name.slice(2)}: switch token or change its value`}>
                        <Icon name="hexagon" size={13} /><span>{tok.name.slice(2)}</span>
                      </button>
                    ) : row.kind !== "color" && (
                      <button className="token-add" data-open={open?.prop === row.prop || undefined}
                        onClick={(e) => { const t = e.currentTarget; setOpen((o) => (o?.prop === row.prop ? null : { prop: row.prop, anchor: t })); }}
                        aria-expanded={open?.prop === row.prop} aria-label={`Use a design token for ${row.label.toLowerCase()}`} title="Use a design token">
                        <Icon name="hexagon" size={14} />
                      </button>
                    ))}
                    {row.tokens && open?.prop === row.prop && (
                      <Popover anchor={open.anchor} label={`${row.label} token`} width={272} onClose={() => setOpen(null)}>
                        <TokenPicker tweaks={tweaks} current={tok} scope={el}
                          candidates={tokens.filter((t) => row.tokens!.includes(t.kind))}
                          onEdit={onToken}
                          onSwitch={(t) => { onProp(row.prop, `var(${t.name})`, tok?.name); setOpen(null); }} />
                      </Popover>
                    )}
                  </div>
                );
              })}
            </section>
          );
        })}
      </div>
      {Object.keys(edited).length > 0 && (
        <footer className="inspector-foot">
          <button className="ghost" onClick={onReset}><Icon name="undo" size={15} />Reset this element</button>
        </footer>
      )}
    </section>
  );
}

/** A value field: type and press Enter, or nudge numbers with the arrow keys (Shift for ×10). */
export function Field({ kind, value, onCommit, label, preview, compact, scope }: {
  kind: PropKind | "text"; value: string; onCommit: (v: string) => void; label: string;
  /** what the swatch shows when the value itself (say var(--x)) can't be drawn outside the page */
  preview?: string; compact?: boolean;
  /** resolve token swatches where the value will land */
  scope?: Element | null;
}) {
  // colours are shown as hex, so "unchanged" means unchanged from what is shown
  const shownValue = kind === "color" ? readable(value) : value;
  const [draft, setDraft] = useState(shownValue);
  const focused = useRef(false);
  useEffect(() => { if (!focused.current) setDraft(shownValue); }, [shownValue]);
  const commit = (v: string) => { const t = v.trim(); if (t && t !== shownValue) onCommit(t); };
  const shown = kind === "color" ? (CSS.supports("color", draft) ? draft : preview ?? value) : "";
  const box = useRef<HTMLSpanElement>(null);
  const [picking, setPicking] = useState(false);
  return (
    <span ref={box} className="field" data-kind={kind} data-compact={compact || undefined}>
      {kind === "color" && (
        <button type="button" className="swatch" style={{ background: shown }} aria-label={`${label}: open colour picker`} aria-expanded={picking}
          onClick={(e) => { e.stopPropagation(); setPicking((p) => !p); }} />
      )}
      {picking && box.current && (
        <Popover anchor={box.current} label={`${label} colour`} onClose={() => setPicking(false)}>
          <ColorPicker value={draft} preview={preview ?? shown} self={label.startsWith("--") ? label : undefined} scope={scope}
            onChange={(css) => { setDraft(css); onCommit(css); }} />
        </Popover>
      )}
      <input value={draft} spellCheck={false} aria-label={label}
        onFocus={(e) => { focused.current = true; e.currentTarget.select(); }}
        onBlur={(e) => { focused.current = false; commit(e.currentTarget.value); }}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") { commit(draft); e.currentTarget.blur(); }
          else if (e.key === "Escape") { setDraft(shownValue); e.currentTarget.blur(); }
          else if ((e.key === "ArrowUp" || e.key === "ArrowDown") && /\d/.test(draft) && kind !== "color") {
            e.preventDefault();
            const dir = e.key === "ArrowUp" ? 1 : -1;
            const v = kind === "weight" ? String(Math.min(900, Math.max(100, Math.round(parseFloat(draft) / 100) * 100 + dir * 100))) : nudge(draft, dir, e.shiftKey);
            setDraft(v); onCommit(v);
          }
          e.stopPropagation();
        }} />
    </span>
  );
}
