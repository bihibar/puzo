import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Agentation, type Annotation } from "agentation";
import { Canvas, agentationBusy, agentationRoot, type CanvasHandle, type Pin, type Tool } from "./Canvas";
import { DesignSystem } from "./DesignSystem";
import { AppView } from "./AppView";
import { SwatchContext, type Swatch } from "./ColorPicker";
import { Inspector } from "./Inspector";
import { NotesPanel } from "./NotesPanel";
import { CopyButton } from "./CopyButton";
import { Icon, type IconName } from "./icons";
import { layout } from "./layout";
import { boxOf, buildPrompt, entries } from "./prompt";
import { fetchNotes, write } from "./store";
import { applyElements, applyTokens, emptyTweaks, fetchTweaks, hasChanges, labelOf, readProp, readTokens, saveTweaks, selectorOf, type Token, type Tweaks } from "./tweaks";
import type { VariantEdit } from "./variants";
import { componentRoot, forceState, statesFor, type StateId } from "./states";
import { group, type Note, type Notes, type Wall } from "./types";

type Page = "screens" | "app" | "design";
const pageFromHash = (): Page => (location.hash.startsWith("#/design") ? "design" : location.hash.startsWith("#/app") ? "app" : "screens");
const appScreenFromHash = () => location.hash.match(/^#\/app\/([\w-]+)/)?.[1] ?? null;
const uid = () => Math.random().toString(36).slice(2, 10);

// Agentation picks elements and writes the note; Pinwall hides its toolbar and markers (the dock and
// the canvas pins replace them) and flips its listening on and off from the dock's tools.
const TAME = "[data-agentation-toolbar]{opacity:0!important;pointer-events:none!important}[data-annotation-marker]{display:none!important}";
function setAgentation(on: boolean) {
  const root = agentationRoot();
  if (!root) return;
  if (!root.querySelector("style[data-pinwall]")) { const st = document.createElement("style"); st.setAttribute("data-pinwall", ""); st.textContent = TAME; root.appendChild(st); }
  const b = root.querySelector<HTMLButtonElement>('[data-agentation-toolbar] button[aria-label="Start feedback mode"], [data-agentation-toolbar] button[aria-label="Exit"]');
  if (!b) return;
  if ((b.getAttribute("aria-label") === "Exit") !== on) b.click();
}

export function App() {
  const [wall, setWall] = useState<Wall | null>(null);
  const [notes, setNotes] = useState<Notes>({});
  const [tweaks, setTweaks] = useState<Tweaks>(emptyTweaks);
  const [tokens, setTokens] = useState<Token[] | null>(null);
  const [page, setPage] = useState<Page>(pageFromHash);
  const [appScreen, setAppScreen] = useState<string | null>(appScreenFromHash);
  const [appFit, setAppFit] = useState(true);
  const [appScale, setAppScale] = useState(1);
  const [tool, setTool] = useState<Tool>("comment");
  const [drawer, setDrawer] = useState(false);
  const [query, setQuery] = useState("");
  const [zoom, setZoom] = useState(0.05);
  const [rev, setRev] = useState(0);
  const [selected, setSelected] = useState<{ screenId: string; el: Element } | null>(null);
  // a component forced into a state stays forced while you select things inside it
  const [forced, setForced] = useState<{ root: Element; state: StateId; undo: () => void } | null>(null);
  const forcedRef = useRef(forced); forcedRef.current = forced;
  const setState = useCallback((state: StateId) => {
    const sel = selected;
    if (!sel) return;
    const root = forcedRef.current && forcedRef.current.root.contains(sel.el) ? forcedRef.current.root : componentRoot(sel.el);
    forcedRef.current?.undo();
    setForced(state === "default" ? null : { root, state, undo: forceState(root, state) });
    requestAnimationFrame(() => setRev((r) => r + 1));
  }, [selected]);
  useEffect(() => {
    const f = forcedRef.current;
    if (f && (!selected || !f.root.isConnected || !f.root.contains(selected.el))) { f.undo(); setForced(null); setRev((r) => r + 1); }
  }, [selected]);
  const activeState: StateId = forced && selected && forced.root.contains(selected.el) ? forced.state : "default";
  const canvas = useRef<CanvasHandle>(null);
  const search = useRef<HTMLInputElement>(null);
  const docs = useRef(new Map<string, { screenId: string; doc: Document }>());
  const tweaksRef = useRef(tweaks); tweaksRef.current = tweaks;
  const pick = useRef<{ screenId: string; el: Element } | null>(null);

  useEffect(() => {
    Promise.all([fetch("/api/wall").then((r) => r.json()), fetchNotes(), fetchTweaks()]).then(([w, n, t]: [Wall, Notes, Tweaks]) => {
      setWall(w); setNotes(n); setTweaks(t);
    });
    const onHash = () => { setPage(pageFromHash()); setAppScreen(appScreenFromHash()); setSelected(null); };
    addEventListener("hashchange", onHash);
    return () => removeEventListener("hashchange", onHash);
  }, []);
  useEffect(() => { if (wall) document.title = `${wall.name} · ${page === "design" ? "Design system" : page === "app" ? "App" : "Screens"} · Pinwall`; }, [wall, page]);

  const projects = useMemo(() => (wall ? group(wall) : []), [wall]);
  const lay = useMemo(() => layout(projects), [projects]);
  const list = useMemo(() => (wall ? entries(wall, notes, tweaks) : []), [wall, notes, tweaks]);
  const count = list.reduce((n, e) => n + e.items.length, 0) + Object.keys(tweaks.tokens).length;
  const pins = useMemo<Pin[]>(() => list.flatMap(({ s, items }) => items.map((e) => {
    const box = e.kind === "note" ? boxOf(e.n) : e.t.box;
    return box ? { id: e.kind === "note" ? e.n.id : e.t.id, screenId: s.id, box, label: e.num } : null;
  }).filter((p): p is Pin => !!p)), [list]);

  // every open page (canvas frames and design-system previews) gets the current tweaks
  const paint = useCallback((doc: Document, screenId: string, t = tweaksRef.current) => {
    applyTokens(doc, t.tokens);
    applyElements(doc, t.elements.filter((e) => e.screenId === screenId));
  }, []);
  const onFrame = useCallback((key: string, screenId: string, doc: Document | null) => {
    if (!doc) { docs.current.delete(key); return; }
    docs.current.set(key, { screenId, doc });
    paint(doc, screenId);
    setTokens((have) => have ?? readTokens(doc));
    setRev((r) => r + 1);
  }, [paint]);
  const onCanvasFrame = useCallback((screenId: string, doc: Document | null) => onFrame(screenId, screenId, doc), [onFrame]);
  const saveTimer = useRef(0);
  const updateTweaks = useCallback((fn: (t: Tweaks) => Tweaks) => {
    setTweaks((prev) => {
      const next = fn(prev);
      for (const { screenId, doc } of docs.current.values()) paint(doc, screenId, next);
      clearTimeout(saveTimer.current);
      saveTimer.current = window.setTimeout(() => saveTweaks(next), 300);
      return next;
    });
    requestAnimationFrame(() => setRev((r) => r + 1));
  }, [paint]);

  const setToken = useCallback((name: string, value: string) => {
    const t = tokens?.find((x) => x.name === name);
    updateTweaks((prev) => {
      const from = prev.tokens[name]?.from ?? t?.value ?? "";
      const next = { ...prev.tokens };
      if (value === from) delete next[name]; else next[name] = { from, to: value };
      return { ...prev, tokens: next };
    });
  }, [tokens, updateTweaks]);

  const setProp = useCallback((prop: string, value: string, token?: string) => {
    const sel = selected;
    if (!sel) return;
    const selector = selectorOf(sel.el);
    const r = sel.el.getBoundingClientRect();
    const current = readProp(sel.el as HTMLElement, prop);
    updateTweaks((prev) => {
      const st = activeState === "default" ? undefined : activeState;
      const i = prev.elements.findIndex((e) => e.screenId === sel.screenId && e.selector === selector && e.state === st);
      const old = i >= 0 ? prev.elements[i] : { id: uid(), screenId: sel.screenId, selector, ...labelOf(sel.el), box: { x: r.left, y: r.top, width: r.width, height: r.height }, props: {}, state: st };
      const from = old.props[prop]?.from ?? current;
      const props = { ...old.props };
      if (value === from) delete props[prop]; else props[prop] = { from, to: value, token: old.props[prop]?.token ?? token };
      const elements = [...prev.elements];
      const next = { ...old, props };
      if (hasChanges(next)) { if (i >= 0) elements[i] = next; else elements.push(next); }
      else if (i >= 0) elements.splice(i, 1);
      return { ...prev, elements };
    });
  }, [selected, updateTweaks, activeState]);

  // swapping a component prop (Variant, Size…) on the component the selection belongs to; never state-scoped
  const setVariant = useCallback((root: Element, axis: string, edit: VariantEdit) => {
    const sel = selected;
    if (!sel) return;
    const selector = selectorOf(root);
    const r = root.getBoundingClientRect();
    updateTweaks((prev) => {
      const i = prev.elements.findIndex((e) => e.screenId === sel.screenId && e.selector === selector && !e.state);
      const old = i >= 0 ? prev.elements[i] : { id: uid(), screenId: sel.screenId, selector, ...labelOf(root), box: { x: r.left, y: r.top, width: r.width, height: r.height }, props: {} };
      const variants = { ...old.variants };
      const from = variants[axis] ? variants[axis].from : edit.from;
      if (from === edit.to) delete variants[axis]; else variants[axis] = { ...edit, from };
      const next = { ...old, variants };
      const elements = [...prev.elements];
      if (hasChanges(next)) { if (i >= 0) elements[i] = next; else elements.push(next); }
      else if (i >= 0) elements.splice(i, 1);
      return { ...prev, elements };
    });
  }, [selected, updateTweaks]);

  const selectedTweak = useMemo(() => {
    if (!selected?.el.isConnected) return null;
    const selector = selectorOf(selected.el);
    const st = activeState === "default" ? undefined : activeState;
    return tweaks.elements.find((e) => e.screenId === selected.screenId && e.selector === selector && e.state === st) ?? null;
  }, [selected, tweaks, activeState]);

  // picking: a click inside a live frame selects the element (and, with the comment tool, Agentation opens a note on it)
  const onPick = useCallback((screenId: string, el: Element | null) => {
    if (tool === "comment" && agentationBusy()) return; // a note is open; keep it on its element
    if (!el) { setSelected(null); return; }
    pick.current = { screenId, el };
    setSelected({ screenId, el });
  }, [tool]);

  const changeNotes = useCallback((id: string, list: Note[]) => {
    setNotes((all) => { const next = { ...all }; if (list.length) next[id] = list; else delete next[id]; return next; });
    write(id, list);
  }, []);
  const onAdd = useCallback((a: Annotation) => {
    const p = pick.current;
    if (!p?.el.isConnected) return;
    const r = p.el.getBoundingClientRect();
    const note: Note = { ...a, screenBox: { x: r.left, y: r.top, width: r.width, height: r.height } };
    setNotes((all) => { const l = [...(all[p.screenId] ?? []), note]; write(p.screenId, l); return { ...all, [p.screenId]: l }; });
  }, []);
  const onUpdate = useCallback((a: Annotation) => {
    setNotes((all) => {
      for (const [id, l] of Object.entries(all)) if (l.some((n) => n.id === a.id)) {
        const next = l.map((n) => (n.id === a.id ? { ...n, ...a } : n)); write(id, next); return { ...all, [id]: next };
      }
      return all;
    });
  }, []);

  // the comment tool keeps Agentation listening, so one click starts a note
  useEffect(() => {
    if (page === "design") return;
    const want = tool === "comment";
    setAgentation(want);
    const t = window.setInterval(() => { if (!agentationBusy()) setAgentation(want); }, 400);
    return () => clearInterval(t);
  }, [tool, page, wall]);

  const goPage = useCallback((p: Page) => { location.hash = p === "design" ? "/design" : p === "app" ? `/app${appScreen ? `/${appScreen}` : ""}` : "/"; }, [appScreen]);
  const openApp = useCallback((id: string) => { location.hash = `/app/${id}`; }, []);
  // the hand belongs to the wall, browsing to the app
  // the app opens ready to click through; the wall opens ready to comment
  useEffect(() => { setTool((t) => (page === "app" ? "browse" : page === "screens" && (t === "browse") ? "comment" : t)); }, [page]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest?.("input, textarea, select, [contenteditable]") || e.metaKey || e.ctrlKey || e.altKey || agentationBusy()) return;
      const k = e.key.toLowerCase();
      if (e.key === "/" && page === "screens") { e.preventDefault(); search.current?.focus(); }
      else if (k === "n") setDrawer((d) => !d);
      else if (k === "c" && page !== "design") setTool("comment");
      else if (k === "v" && page !== "design") setTool("select");
      else if (k === "h" && page === "screens") setTool("hand");
      else if (k === "b" && page === "app") setTool("browse");
      else if (k === "d") goPage(page === "design" ? "screens" : "design");
      else if (e.key === "Escape") setSelected(null);
    };
    addEventListener("keydown", onKey);
    // keys pressed inside a live frame arrive through the frame's window
    for (const { doc } of docs.current.values()) doc.defaultView?.addEventListener("keydown", onKey);
    return () => { removeEventListener("keydown", onKey); for (const { doc } of docs.current.values()) doc.defaultView?.removeEventListener("keydown", onKey); };
  }, [page, goPage, rev]);

  const swatches = useMemo<Swatch[]>(() => (tokens ?? []).filter((t) => t.kind === "color" || t.kind === "palette")
    .map((t) => ({
      name: t.name, value: tweaks.tokens[t.name]?.to && CSS.supports("color", tweaks.tokens[t.name].to) ? tweaks.tokens[t.name].to : t.resolved,
      group: t.kind === "palette" ? "palette" : "semantic", family: t.kind === "palette" ? t.group : undefined,
      ref: (tweaks.tokens[t.name]?.to ?? t.value).match(/^var\((--[\w-]+)\)$/)?.[1], raw: t.raw,
      mix: (tweaks.tokens[t.name]?.to ?? t.value).match(/^color-mix\(.*?var\((--[\w-]+)\)/)?.[1],
    })), [tokens, tweaks.tokens]);

  if (!wall) return <div className="loading" />;
  const screen = selected ? wall.screens.find((s) => s.id === selected.screenId) : null;
  const copy = async () => (await buildPrompt(wall, notes, tweaks, tokens)).text;
  const tools: { id: Tool; icon: IconName; label: string; key: string }[] = [
    ...(page === "app" ? [{ id: "browse" as Tool, icon: "playSolid" as IconName, label: "Browse (follow links)", key: "B" }] : []),
    { id: "comment", icon: "commentSolid", label: "Comment", key: "C" },
    { id: "select", icon: "selectSolid", label: "Select", key: "V" },
    ...(page === "screens" ? [{ id: "hand" as Tool, icon: "handSolid" as IconName, label: "Hand", key: "H" }] : []),
  ];
  const inspector = selected && screen && selected.el.isConnected && (
    <Inspector el={selected.el} screenId={selected.screenId} screenName={screen.name} tokens={tokens ?? []} tweaks={tweaks} rev={rev}
      edited={selectedTweak?.props ?? {}}
      component={forced?.root ?? componentRoot(selected.el)}
      states={statesFor(forced?.root ?? componentRoot(selected.el))} state={activeState} onState={setState}
      onProp={setProp} onToken={setToken} onVariant={setVariant} onClose={() => setSelected(null)}
      onReset={() => { const id = selectedTweak?.id; if (id) updateTweaks((p) => ({ ...p, elements: p.elements.filter((e) => e.id !== id) })); }} />
  );
  const toolButtons = tools.map((t) => (
    <button key={t.id} className="tool" aria-pressed={tool === t.id} onClick={() => setTool(t.id)} title={`${t.label} (${t.key})`} aria-label={t.label}>
      <Icon name={t.icon} size={18} className={t.id === "select" ? "flip" : ""} />
    </button>
  ));
  const agentation = <Agentation appName={wall.name} enableKeyboardShortcuts={false} onAnnotationAdd={onAdd} onAnnotationUpdate={onUpdate} className="pinwall-agentation" />;

  return (
    <SwatchContext.Provider value={swatches}>
    <div className="app" data-page={page} data-drawer={drawer || undefined} data-inspecting={(page !== "design" && !!selected?.el.isConnected) || undefined}>
      <header className="topbar" data-feedback-toolbar>
        <div className="brand"><span className="brand-mark"><Icon name="pin" size={16} /></span><strong>{wall.name}</strong></div>
        <nav className="pages" aria-label="Pages">
          <button aria-current={page === "screens" ? "page" : undefined} onClick={() => goPage("screens")}><Icon name="layers" size={15} />Screens<span className="pages-n">{wall.screens.length}</span></button>
          <button aria-current={page === "app" ? "page" : undefined} onClick={() => goPage("app")} title="Walk through the app"><Icon name="desktop" size={15} />App</button>
          <button aria-current={page === "design" ? "page" : undefined} onClick={() => goPage("design")} title="Design system (D)"><Icon name="palette" size={15} />Design system{Object.keys(tweaks.tokens).length > 0 && <span className="dot" />}</button>
        </nav>
        {page === "screens" && (
          <label className="search">
            <Icon name="search" size={16} />
            <input ref={search} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find a screen" aria-label="Find a screen"
              onKeyDown={(e) => {
                if (e.key === "Escape") { setQuery(""); e.currentTarget.blur(); }
                if (e.key === "Enter") { const q = query.toLowerCase(); const hit = lay.frames.find((f) => `${f.s.project} ${f.s.topic} ${f.s.name}`.toLowerCase().includes(q)); if (hit) canvas.current?.focus(hit.s.id); }
              }} />
            <kbd>/</kbd>
          </label>
        )}
        <div className="bar-end">
          <button className="ghost" onClick={() => setDrawer((d) => !d)} aria-pressed={drawer} title="Changes (N)">
            <Icon name="notes" size={16} />Changes{count > 0 && <span className="count">{count}</span>}
          </button>
          <CopyButton count={count} onCopy={copy} />
        </div>
      </header>

      {page === "screens" ? (
        <>
          <Canvas ref={canvas} lay={lay} pins={pins} query={query} tool={tool} boost={Object.keys(tweaks.tokens).length > 0} rev={rev}
            selected={selected} onZoom={setZoom} onFrame={onCanvasFrame} onPick={onPick} onPin={() => setDrawer(true)} onApp={openApp} />
          <div className="dock" data-feedback-toolbar role="toolbar" aria-label="Tools">
            {toolButtons}
            <span className="dock-rule" />
            <button className="tool" onClick={() => canvas.current?.zoomBy(0.8)} aria-label="Zoom out" title="Zoom out (−)"><Icon name="minusSolid" size={16} /></button>
            <button className="dock-zoom" onClick={() => canvas.current?.zoomTo(1)} title="Zoom to 100%">{Math.round(zoom * 100)}%</button>
            <button className="tool" onClick={() => canvas.current?.zoomBy(1.25)} aria-label="Zoom in" title="Zoom in (+)"><Icon name="plusSolid" size={16} /></button>
            <button className="tool" onClick={() => canvas.current?.fit()} aria-label="Fit everything" title="Fit everything (0)"><Icon name="fitSolid" size={16} /></button>
          </div>
          {inspector}
          {agentation}
        </>
      ) : page === "app" ? (
        <>
          <AppView wall={wall} projects={projects} screenId={appScreen} tool={tool} rev={rev} pins={pins} fit={appFit} selected={selected}
            onNavigate={openApp} onFrame={onFrame} onPick={onPick} onScale={setAppScale} />
          <div className="dock" data-feedback-toolbar role="toolbar" aria-label="Tools">
            {toolButtons}
            <span className="dock-rule" />
            <button className="dock-zoom" onClick={() => setAppFit((f) => !f)} title={appFit ? "Show at 100%" : "Fit to window"}>{appFit ? `Fit · ${Math.round(appScale * 100)}%` : "100%"}</button>
          </div>
          {inspector}
          {agentation}
        </>
      ) : (
        <DesignSystem projects={projects} tokens={tokens} tweaks={tweaks} onToken={setToken} onFrame={onFrame} rev={rev} />
      )}

      <NotesPanel open={drawer} list={list} tweaks={tweaks}
        onOpen={(id, itemId) => {
          goPage("screens");
          const p = pins.find((x) => x.id === itemId);
          requestAnimationFrame(() => canvas.current?.focus(id, p?.box));
        }}
        onDeleteNote={(id, noteId) => changeNotes(id, (notes[id] ?? []).filter((n) => n.id !== noteId))}
        onDeleteTweak={(id) => updateTweaks((p) => ({ ...p, elements: p.elements.filter((e) => e.id !== id) }))}
        onResetToken={(name) => updateTweaks((p) => { const t = { ...p.tokens }; delete t[name]; return { ...p, tokens: t }; })}
        onTokens={() => { goPage("design"); setDrawer(false); }}
        onClose={() => setDrawer(false)} />
    </div>
    </SwatchContext.Provider>
  );
}
