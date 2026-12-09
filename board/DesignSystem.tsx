import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "./icons";
import { Field } from "./Inspector";
import { Popover } from "./Popover";
import { TokenPicker } from "./TokenPicker";
import { Specimen, fieldKind } from "./tokenUi";
import { KIND_LABEL, KIND_ORDER, type Token, type TokenKind, type Tweaks } from "./tweaks";
import type { Project, Screen } from "./types";

type Props = {
  projects: Project[]; tokens: Token[] | null; tweaks: Tweaks;
  onToken: (name: string, value: string) => void;
  onFrame: (key: string, screenId: string, doc: Document | null) => void;
  rev: number;
  /** the board's side panels: the token list goes left, the selected token's editor goes right */
  left: HTMLElement | null; right: HTMLElement | null;
};

const HIT_STYLE = "[data-puzo-hit]{outline:2px solid #ec003f !important;outline-offset:-1px !important}";
const PREVIEW_MAX = 6;

/** Tokens in the left panel, the selected token's editor in the right one, and real screens in
 *  between that redraw as you edit, with every element that uses the token outlined. */
export function DesignSystem({ projects, tokens, tweaks, onToken, onFrame, rev, left, right }: Props) {
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<string | null>(null);
  const [proj, setProj] = useState(projects.find((p) => /B2C/.test(p.name))?.name ?? projects[0]?.name);
  const [showUses, setShowUses] = useState(true);
  const [linkFrom, setLinkFrom] = useState<HTMLElement | null>(null);
  const [closed, setClosed] = useState<Set<TokenKind>>(() => new Set(["palette"]));

  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (tokens ?? []).filter((t) => !s || t.name.toLowerCase().includes(s) || t.resolved.toLowerCase().includes(s));
  }, [tokens, q]);
  const kinds = useMemo(() => KIND_ORDER.map((k) => ({ k, items: list.filter((t) => t.kind === k) })).filter((x) => x.items.length), [list]);
  const token = tokens?.find((t) => t.name === sel) ?? (tokens?.find((t) => t.kind === "color") || null);
  const edits = Object.entries(tweaks.tokens);

  const screens = useMemo(() => {
    const p = projects.find((x) => x.name === proj) ?? projects[0];
    // one screen per topic first, so the preview covers the most ground
    const firsts = p?.topics.map((t) => t.screens.find((s) => s.snapshot)).filter(Boolean) as Screen[];
    const rest = p?.topics.flatMap((t) => t.screens.filter((s) => s.snapshot && !firsts.includes(s))) ?? [];
    return [...firsts, ...rest].slice(0, PREVIEW_MAX);
  }, [projects, proj]);

  const row = (t: Token | undefined, name: string, value: string, extra?: React.ReactNode) => (
    <div key={name} className="ds-row" data-on={token?.name === name || undefined}>
      <button className="ds-row-main" onClick={() => setSel(name)} title={`${name}: ${value}`}>
        {t ? <Specimen t={t} value={tweaks.tokens[name]?.to} small /> : <span className="spec small" />}
        <span className="ds-row-name">{name.slice(2)}{tweaks.tokens[name] && !extra && <span className="dot" />}{t?.raw && !tweaks.tokens[name] && <span className="raw-tag" title="Written as a raw value instead of pointing at a primitive">raw</span>}</span>
        <span className="ds-row-value">{value.replace(/^var\(--(.+)\)$/, "→ $1")}</span>
      </button>
      {extra}
    </div>
  );

  return (
    <div className="ds" data-feedback-toolbar>
      {left && createPortal(
        <div className="ds-list">
          <label className="search side-search">
            <Icon name="search" size={14} />
            <input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.stopPropagation()} placeholder="Find a token" aria-label="Find a token" />
          </label>
          <div className="ds-kinds">
            {!tokens && <p className="side-empty">Reading tokens from the screens…</p>}
            {tokens && !tokens.length && <p className="side-empty">These screens don't define any design tokens.</p>}
            {edits.length > 0 && (
              <section className="ds-kind">
                <h3 className="ds-kind-head static">Changed <span className="label-count">{edits.length}</span></h3>
                {edits.map(([name, e]) => row(tokens?.find((x) => x.name === name), name, e.to,
                  <button className="icon-button small" onClick={() => onToken(name, e.from)} aria-label={`Reset ${name}`} title={`Reset to ${e.from}`}><Icon name="undo" size={14} /></button>))}
              </section>
            )}
            {kinds.map(({ k, items }) => {
              const isClosed = closed.has(k) && !q;
              return (
                <section key={k} className="ds-kind">
                  <button className="ds-kind-head" aria-expanded={!isClosed}
                    onClick={() => setClosed((c) => { const n = new Set(c); if (n.has(k)) n.delete(k); else n.add(k); return n; })}>
                    <Icon name={isClosed ? "right" : "down"} size={14} />
                    {KIND_LABEL[k]} <span className="label-count">{items.length}</span>
                  </button>
                  {!isClosed && items.map((t) => row(t, t.name, tweaks.tokens[t.name]?.to ?? (t.ref ? t.value : t.resolved)))}
                </section>
              );
            })}
          </div>
        </div>, left)}

      {right && createPortal(token ? (
        <section className="ds-editor" aria-label="Selected token">
          <header className="inspector-head">
            <Specimen t={token} value={tweaks.tokens[token.name]?.to} small />
            <div className="inspector-title">
              <strong>{token.name.slice(2)}</strong>
              <span className="inspector-where">{KIND_LABEL[token.kind]} · used {token.uses}× in the CSS</span>
            </div>
          </header>
          <div className="inspector-group">
            <h3>Value</h3>
            <div className="prop-row">
              <span className="prop-label">{token.ref ? "Points at" : "Value"}</span>
              <Field kind={fieldKind(token.kind)} label={token.name} preview={token.resolved}
                value={tweaks.tokens[token.name]?.to ?? token.value} onCommit={(v) => onToken(token.name, v)} />
              <button className="token-add" onClick={(e) => setLinkFrom(linkFrom ? null : e.currentTarget)} aria-expanded={!!linkFrom} aria-label="Point this token at another token" title="Point this token at another token">
                <Icon name="hexagon" size={14} />
              </button>
              {linkFrom && (
                <Popover anchor={linkFrom} label="Link to a token" width={272} onClose={() => setLinkFrom(null)}>
                  <TokenPicker tweaks={tweaks}
                    current={tokens?.find((t) => t.name === tweaks.tokens[token.name]?.to.match(/^var\((--[\w-]+)\)$/)?.[1])}
                    candidates={(tokens ?? []).filter((t) => t.name !== token.name && (t.kind === token.kind || (token.kind === "color" && t.kind === "palette") || (token.kind === "palette" && t.kind === "color")))}
                    onEdit={onToken}
                    onSwitch={(t) => { onToken(token.name, `var(${t.name})`); setLinkFrom(null); }} />
                </Popover>
              )}
            </div>
            {tweaks.tokens[token.name] && <p className="ds-meta">Was <code>{tweaks.tokens[token.name].from}</code></p>}
            {token.raw && !tweaks.tokens[token.name] && <p className="ds-meta"><strong className="raw-text">Raw value.</strong> It doesn't point at a primitive.</p>}
          </div>
          <div className="inspector-group">
            <h3>Defined in</h3>
            <p className="ds-meta"><code>{token.selector.length > 64 ? `${token.selector.slice(0, 63)}…` : token.selector}</code></p>
            <p className="ds-meta">A change here applies to every screen.</p>
          </div>
          {tweaks.tokens[token.name] && (
            <footer className="inspector-foot">
              <button className="ghost" onClick={() => onToken(token.name, tweaks.tokens[token.name].from)}><Icon name="undo" size={15} />Reset this token</button>
            </footer>
          )}
        </section>
      ) : (
        <div className="empty"><span className="empty-mark"><Icon name="palette" size={20} /></span><p>Pick a token on the left to change it everywhere.</p></div>
      ), right)}

      <main className="ds-main">
        <section className="ds-preview">
          <div className="ds-preview-bar">
            <div className="pills" role="tablist" aria-label="Preview screens from">
              {projects.map((p) => (
                <button key={p.name} role="tab" aria-selected={p.name === proj} className="pill" onClick={() => setProj(p.name)}>{p.name}</button>
              ))}
            </div>
            <label className="check">
              <input type="checkbox" checked={showUses} onChange={(e) => setShowUses(e.target.checked)} />
              <Icon name="eye" size={15} />Outline where it's used
            </label>
          </div>
          <div className="ds-grid">
            {screens.map((s) => (
              <Preview key={s.id} s={s} token={showUses ? token : null} rev={rev} onFrame={onFrame} />
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}

/** A real screen, scaled to the card, that takes token edits live. */
function Preview({ s, token, rev, onFrame }: { s: Screen; token: Token | null; rev: number; onFrame: Props["onFrame"] }) {
  const box = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const [scale, setScale] = useState(0.3);
  const [doc, setDoc] = useState<Document | null>(null);
  const [hits, setHits] = useState<number | null>(null);
  const key = `ds:${s.id}`;
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setScale(e.contentRect.width / s.w));
    ro.observe(box.current!);
    return () => { ro.disconnect(); onFrame(key, s.id, null); };
  }, [s, key, onFrame]);
  useEffect(() => {
    if (!doc) return;
    const t = window.setTimeout(() => setHits(token ? markUses(doc, token) : (clearUses(doc), null)), 120);
    return () => clearTimeout(t);
  }, [doc, token, rev]);
  const h = Math.min(s.h, 1100);
  return (
    <figure className="ds-card">
      <div ref={box} className="ds-shot" style={{ height: h * scale }}>
        <iframe ref={frame} title={s.name} src={`/wall/snaps/${s.id}.html`} style={{ width: s.w, height: h, transform: `scale(${scale})` }} tabIndex={-1}
          onLoad={(e) => { const d = e.currentTarget.contentDocument; setDoc(d); onFrame(key, s.id, d); }} />
      </div>
      <figcaption>
        <span>{s.name}</span>
        {hits !== null && <span className="ds-hits" data-none={hits === 0 || undefined}>{hits} use{hits === 1 ? "" : "s"}</span>}
      </figcaption>
    </figure>
  );
}

const PROBE: Partial<Record<TokenKind, string[]>> = {
  color: ["color", "background-color", "border-top-color"], palette: ["color", "background-color", "border-top-color"],
  size: ["font-size"], weight: ["font-weight"], radius: ["border-top-left-radius"], family: ["font-family"], shadow: ["box-shadow"],
};

function clearUses(doc: Document) {
  for (const el of Array.from(doc.querySelectorAll("[data-puzo-hit]"))) el.removeAttribute("data-puzo-hit");
}

/** Outlines the elements whose value is this token's value, the closest a static page gets to "where it's used". */
function markUses(doc: Document, t: Token): number {
  clearUses(doc);
  const props = PROBE[t.kind];
  if (!props || !doc.body) return 0;
  if (!doc.getElementById("puzo-hit")) { const st = doc.createElement("style"); st.id = "puzo-hit"; st.textContent = HIT_STYLE; doc.head.appendChild(st); }
  const win = doc.defaultView!;
  const probe = doc.createElement("span");
  probe.style.cssText = "position:absolute;visibility:hidden";
  doc.body.appendChild(probe);
  const want = props.map((p) => { probe.style.setProperty(p === "border-top-color" ? "border-top-color" : p, `var(${t.name})`); if (p === "border-top-color") probe.style.borderTopStyle = "solid"; return win.getComputedStyle(probe).getPropertyValue(p); });
  probe.remove();
  let n = 0;
  const all = doc.body.querySelectorAll<HTMLElement>("*");
  for (let i = 0; i < all.length && i < 8000; i++) {
    const el = all[i];
    if (!el.offsetWidth && !el.offsetHeight) continue;
    const cs = win.getComputedStyle(el);
    const hit = props.some((p, j) => {
      const v = cs.getPropertyValue(p);
      if (!v || v !== want[j]) return false;
      if (p === "color") return Array.from(el.childNodes).some((c) => c.nodeType === 3 && c.textContent!.trim());
      if (p === "background-color") return !/rgba\(0, 0, 0, 0\)/.test(v);
      if (p === "border-top-color") return cs.borderTopWidth !== "0px" && cs.borderTopStyle !== "none";
      if (p === "font-size" || p === "font-weight" || p === "font-family") return Array.from(el.childNodes).some((c) => c.nodeType === 3 && c.textContent!.trim());
      if (p === "border-top-left-radius") return v !== "0px";
      if (p === "box-shadow") return v !== "none";
      return true;
    });
    if (hit) { el.setAttribute("data-puzo-hit", ""); n++; }
  }
  return n;
}
