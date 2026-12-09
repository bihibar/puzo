import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { pickable, picks, type Box, type Pin, type Tool } from "./Canvas";
import { Icon } from "./icons";
import type { Project, Screen, Wall } from "./types";

type Compare = "off" | "side" | "swipe";
type Props = {
  wall: Wall; projects: Project[]; screenId: string | null; tool: Tool; rev: number; pins: Pin[]; fit: boolean;
  selected: { screenId: string; el: Element } | null;
  /** where the page list goes: the board's left panel */
  slot: HTMLElement | null;
  /** a note being written or edited, drawn under this box */
  composer: { screenId: string; box: Box; node: React.ReactNode } | null;
  onNavigate: (id: string) => void;
  onFrame: (key: string, screenId: string, doc: Document | null) => void;
  onPick: (screenId: string, el: Element | null) => void;
  onScale: (z: number) => void;
};

const pathOf = (url: string) => { try { const u = new URL(url); return u.pathname; } catch { return url; } };
const routeOf = (url: string) => { try { const u = new URL(url); return u.pathname + u.search; } catch { return url; } };
const MARK = "[data-pw-mark] [data-puzo-orig]{outline:2px dashed #ec003f !important;outline-offset:2px !important}";

/** The captured app as an app: one screen at a time in a browser frame. Links go where they would
 *  in the real app (to the captured screen for that route), each route's captured states can be
 *  loaded, and the screen can be compared with the original or with another state. */
export function AppView({ wall, projects, screenId, tool, rev, pins, fit, selected, slot, composer, onNavigate, onFrame, onPick, onScale }: Props) {
  const screen = wall.screens.find((s) => s.id === screenId && s.snapshot) ?? wall.screens.find((s) => s.snapshot)!;
  const project = screen.project;
  const [compare, setCompare] = useState<Compare>("off");
  const [against, setAgainst] = useState<string>("original");
  const [swipe, setSwipe] = useState(0.5);
  const [toast, setToast] = useState<string | null>(null);
  const [url, setUrl] = useState(routeOf(screen.url));
  const area = useRef<HTMLDivElement>(null);
  const [areaW, setAreaW] = useState(1000);
  useEffect(() => { setUrl(routeOf(screen.url)); area.current?.scrollTo({ top: 0, left: 0 }); }, [screen]);
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setAreaW(e.contentRect.width));
    ro.observe(area.current!);
    return () => ro.disconnect();
  }, []);

  // the same route's other captures are its states
  const states = useMemo(() => wall.screens.filter((s) => s.project === project && s.snapshot && pathOf(s.url) === pathOf(screen.url)), [wall, project, screen]);
  const other = against === "original" ? screen : wall.screens.find((s) => s.id === against) ?? screen;
  useEffect(() => { if (against !== "original" && !states.some((s) => s.id === against)) setAgainst("original"); }, [states, against]);

  const go = useCallback((href: string) => {
    let target: URL;
    try { target = new URL(href, screen.url || "http://app/"); } catch { return; }
    const key = target.pathname + target.search, path = target.pathname;
    const pool = wall.screens.filter((s) => s.snapshot);
    const hit = pool.find((s) => s.project === project && routeOf(s.url) === key) ?? pool.find((s) => s.project === project && pathOf(s.url) === path)
      ?? pool.find((s) => routeOf(s.url) === key) ?? pool.find((s) => pathOf(s.url) === path);
    if (hit) onNavigate(hit.id);
    else { setToast(`${key} wasn't captured`); window.setTimeout(() => setToast(null), 2200); }
  }, [wall, screen, project, onNavigate]);

  const panes = compare === "side" ? 2 : 1;
  const scale = fit ? Math.min(1, (areaW - (panes - 1) * 16) / panes / screen.w) : 1;
  useEffect(() => onScale(scale), [scale, onScale]);
  const height = Math.max(screen.h, compare !== "off" ? other.h : 0);

  // the screen you edit: tweaks applied, clicks picked or followed
  const latest = useRef({ tool, onPick, go }); latest.current = { tool, onPick, go };
  const [hover, setHover] = useState<Element | null>(null);
  const bind = useCallback((iframe: HTMLIFrameElement, id: string) => {
    const w = iframe.contentWindow as (Window & { __puzoApp?: boolean }) | null;
    const doc = iframe.contentDocument;
    if (!w || !doc) return;
    onFrame(`app:${id}`, id, doc);
    if (!doc.getElementById("puzo-mark")) { const st = doc.createElement("style"); st.id = "puzo-mark"; st.textContent = MARK; doc.head.appendChild(st); }
    if (w.__puzoApp) return;
    w.__puzoApp = true;
    w.addEventListener("click", (e) => {
      const { tool: t, onPick: pick, go: nav } = latest.current;
      const target = e.target as Element;
      if (t === "browse") {
        const a = target.closest("a[href]");
        if (a) { e.preventDefault(); e.stopPropagation(); nav(a.getAttribute("href")!); }
        return;
      }
      if (!picks(t)) return;
      e.preventDefault(); e.stopPropagation();
      pick(id, pickable(target));
    }, true);
    w.addEventListener("mousedown", (e) => { if (picks(latest.current.tool)) e.preventDefault(); }, true);
    w.addEventListener("wheel", (e) => {
      // inner scroll panels of the page still scroll themselves; everything else scrolls the browser view
      let n = e.target as Element | null;
      while (n && n !== doc.body) {
        const cs = w.getComputedStyle(n);
        if (/(auto|scroll)/.test(cs.overflowY + cs.overflowX) && (n.scrollHeight > n.clientHeight + 1 || n.scrollWidth > n.clientWidth + 1)) return;
        n = n.parentElement;
      }
      e.preventDefault();
      area.current?.scrollBy({ left: e.deltaX, top: e.deltaY });
    }, { passive: false });
    w.addEventListener("mousemove", (e) => { if (picks(latest.current.tool)) setHover(pickable(e.target)); });
    w.addEventListener("mouseleave", () => setHover(null));
  }, [onFrame]);
  useEffect(() => () => onFrame(`app:${screen.id}`, screen.id, null), [screen.id, onFrame]);
  useEffect(() => () => onFrame(`cmp:${other.id}`, other.id, null), [other.id, against, onFrame]);
  useEffect(() => { if (!picks(tool)) setHover(null); }, [tool]);
  const [doc, setDoc] = useState<Document | null>(null);
  useEffect(() => { doc?.documentElement.toggleAttribute("data-pw-mark", compare !== "off"); }, [doc, compare, rev]);

  const box = (el: Element | null | undefined) => {
    if (!el?.isConnected || el.ownerDocument !== doc) return null;
    const r = el.getBoundingClientRect();
    return { left: r.left * scale, top: r.top * scale, width: r.width * scale, height: r.height * scale };
  };
  void rev;
  const sel = selected?.screenId === screen.id ? box(selected.el) : null;
  const hov = box(hover);
  const myPins = pins.filter((p) => p.screenId === screen.id);
  const offset = compare === "side" ? screen.w * scale + 16 : 0;

  const groups = useMemo(() => {
    const p = projects.find((x) => x.name === project);
    const seen = new Set<string>();
    return (p?.topics ?? []).map((t) => ({
      name: t.name,
      routes: t.screens.filter((s) => { const k = pathOf(s.url); if (!s.snapshot || seen.has(k)) return false; seen.add(k); return true; }),
    })).filter((g) => g.routes.length);
  }, [projects, project]);
  const routes = useMemo(() => [...new Set(wall.screens.filter((s) => s.project === project && s.snapshot).map((s) => routeOf(s.url)))], [wall, project]);

  return (
    <div className="appview" data-feedback-toolbar>
      {slot && createPortal(<div className="app-pages">
        <label className="app-project">
          <select value={project} aria-label="App"
            onChange={(e) => { const first = wall.screens.find((s) => s.project === e.target.value && s.snapshot); if (first) onNavigate(first.id); }}>
            {projects.map((p) => <option key={p.name} value={p.name}>{p.name}</option>)}
          </select>
          <Icon name="down" size={16} />
        </label>
        <nav className="app-routes" aria-label="Pages">
          {groups.map((g) => (
            <section key={g.name}>
              <h3>{g.name}</h3>
              {g.routes.map((s) => {
                const n = wall.screens.filter((x) => x.project === project && x.snapshot && pathOf(x.url) === pathOf(s.url)).length;
                const on = pathOf(s.url) === pathOf(screen.url);
                return (
                  <button key={s.id} className="app-route" aria-current={on ? "page" : undefined} onClick={() => onNavigate(s.id)} title={routeOf(s.url)}>
                    <span>{s.name}</span>{n > 1 && <span className="app-route-n">{n}</span>}
                  </button>
                );
              })}
            </section>
          ))}
        </nav>
      </div>, slot)}

      <section className="browser">
        <header className="browser-bar" data-feedback-toolbar>
          <button className="icon-button small" onClick={() => history.back()} aria-label="Back" title="Back"><Icon name="back" size={16} /></button>
          <button className="icon-button small" onClick={() => history.forward()} aria-label="Forward" title="Forward"><Icon name="forward" size={16} /></button>
          <form className="url" onSubmit={(e) => { e.preventDefault(); go(url); }}>
            <Icon name="search" size={14} />
            <input value={url} onChange={(e) => setUrl(e.target.value)} list="puzo-routes" spellCheck={false} aria-label="Address"
              onFocus={(e) => e.currentTarget.select()} onKeyDown={(e) => e.stopPropagation()} />
            <datalist id="puzo-routes">{routes.map((r) => <option key={r} value={r} />)}</datalist>
          </form>
          <label className="bar-select" title="Captured states of this page">
            <span className="bar-select-k">State</span>
            <select value={screen.id} onChange={(e) => onNavigate(e.target.value)} aria-label="State" disabled={states.length < 2}>
              {states.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <span className="bar-select-n">{states.length}</span>
          </label>
          <div className="seg" role="radiogroup" aria-label="Compare">
            {(["off", "side", "swipe"] as Compare[]).map((c) => (
              <button key={c} role="radio" aria-checked={compare === c} onClick={() => setCompare(c)}>{c === "off" ? "Edit" : c === "side" ? "Side by side" : "Swipe"}</button>
            ))}
          </div>
          {compare !== "off" && (
            <label className="bar-select">
              <span className="bar-select-k">With</span>
              <select value={against} onChange={(e) => setAgainst(e.target.value)} aria-label="Compare with">
                <option value="original">Original (no changes)</option>
                {states.filter((s) => s.id !== screen.id).map((s) => <option key={s.id} value={s.id}>State: {s.name}</option>)}
              </select>
            </label>
          )}
        </header>

        <div ref={area} className="browser-view" data-compare={compare}>
          <div className="browser-page" style={{ width: compare === "side" ? screen.w * scale * 2 + 16 : screen.w * scale, height: height * scale }}>
            {compare !== "off" && (
              <div className="pane pane-ref" style={{ width: other.w * scale, height: other.h * scale }}>
                <iframe key={`ref:${other.id}:${against}`} title={`${other.name} (compare)`} src={`/wall/snaps/${other.id}.html`} tabIndex={-1}
                  style={{ width: other.w, height: other.h, transform: `scale(${scale})` }}
                  onLoad={(e) => { if (against !== "original") onFrame(`cmp:${other.id}`, other.id, e.currentTarget.contentDocument); }} />
                <span className="pane-label">{against === "original" ? "Original" : other.name}</span>
              </div>
            )}
            <div className="pane pane-live" style={{ left: offset, width: screen.w * scale, height: screen.h * scale, clipPath: compare === "swipe" ? `inset(0 0 0 ${swipe * 100}%)` : undefined }}>
              <iframe key={screen.id} title={screen.name} src={`/wall/snaps/${screen.id}.html`}
                style={{ width: screen.w, height: screen.h, transform: `scale(${scale})` }}
                onLoad={(e) => { bind(e.currentTarget, screen.id); setDoc(e.currentTarget.contentDocument); }} />
              {compare !== "off" && <span className="pane-label pane-label-live">With changes</span>}
              {hov && <div className="outline outline-hover flat" style={hov} />}
              {sel && <div className="outline outline-selected flat" style={sel} />}
              {myPins.map((p) => (
                <span key={p.id} className="pin flat" style={{ left: (p.box.x + p.box.width) * scale, top: p.box.y * scale }}><span>{p.label}</span></span>
              ))}
            </div>
            {composer?.screenId === screen.id && (
              <div className="composer flat" style={{ left: offset + composer.box.x * scale, top: (composer.box.y + composer.box.height) * scale }}>{composer.node}</div>
            )}
            {compare === "swipe" && (
              <div className="swipe" style={{ left: `${swipe * 100}%` }} data-feedback-toolbar
                onPointerDown={(e) => {
                  const el = e.currentTarget.parentElement!; e.currentTarget.setPointerCapture(e.pointerId);
                  const move = (ev: PointerEvent) => { const r = el.getBoundingClientRect(); setSwipe(Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width))); };
                  const up = () => { removeEventListener("pointermove", move); removeEventListener("pointerup", up); };
                  addEventListener("pointermove", move); addEventListener("pointerup", up);
                }}>
                <span className="swipe-handle" />
              </div>
            )}
          </div>
        </div>
        {toast && <div className="toast" role="status">{toast}</div>}
      </section>
    </div>
  );
}

export const firstSnapshot = (wall: Wall): Screen | undefined => wall.screens.find((s) => s.snapshot);
