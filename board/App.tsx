import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Canvas, type Box, type CanvasHandle, type Pin, type Tool } from "./Canvas";
import { DesignSystem } from "./DesignSystem";
import { AppView } from "./AppView";
import { SwatchContext, type Swatch } from "./ColorPicker";
import { Inspector } from "./Inspector";
import { NoteComposer } from "./NoteComposer";
import { describe, noteFor } from "./notes";
import { NotesPanel } from "./NotesPanel";
import { ScreenList } from "./ScreenList";
import { CopyButton } from "./CopyButton";
import { Icon, type IconName } from "./icons";
import { layout } from "./layout";
import { boxOf, buildPrompt, entries } from "./prompt";
import { useCompanion } from "./run";
import { ClaudeSetup, EmptyWall, RunPanel } from "./RunPanel";
import { fetchNotes, write } from "./store";
import { applyElements, applyTokens, emptyTweaks, fetchTweaks, hasChanges, labelOf, readProp, readTokens, saveTweaks, selectorOf, type Token, type Tweaks } from "./tweaks";
import type { VariantEdit } from "./variants";
import { componentRoot, forceState, statesFor, type StateId } from "./states";
import { group, type Note, type Notes, type Wall } from "./types";

type Page = "screens" | "app" | "design";
const pageFromHash = (): Page => (location.hash.startsWith("#/design") ? "design" : location.hash.startsWith("#/app") ? "app" : "screens");
const appScreenFromHash = () => location.hash.match(/^#\/app\/([\w-]+)/)?.[1] ?? null;
const uid = () => Math.random().toString(36).slice(2, 10);

const noop = () => {};

export function App() {
  const [wall, setWall] = useState<Wall | null>(null);
  const [notes, setNotes] = useState<Notes>({});
  const [tweaks, setTweaks] = useState<Tweaks>(emptyTweaks);
  const [tokens, setTokens] = useState<Token[] | null>(null);
  const [page, setPage] = useState<Page>(pageFromHash);
  const [appScreen, setAppScreen] = useState<string | null>(appScreenFromHash);
  const [appFit, setAppFit] = useState(true);
  const [tool, setTool] = useState<Tool>("select");
  // the right panel: the selection's styles, or everything that will be sent
  const [tab, setTab] = useState<"design" | "changes">("design");
  const [focused, setFocused] = useState<string | null>(null);
  // the App and Design system pages put their own lists and editor into the side panels
  const [leftSlot, setLeftSlot] = useState<HTMLElement | null>(null);
  const [rightSlot, setRightSlot] = useState<HTMLElement | null>(null);
  const [query, setQuery] = useState("");
  const [rev, setRev] = useState(0);
  const [selected, setSelected] = useState<{ screenId: string; el: Element } | null>(null);
  // a note being written (on `el`) or edited (`noteId`), shown under `box` on its screen
  const [composing, setComposing] = useState<{ screenId: string; box: Box; about: string; el?: Element; noteId?: string; text?: string } | null>(null);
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

  useEffect(() => {
    Promise.all([fetch("/api/wall").then((r) => r.json()), fetchNotes(), fetchTweaks()]).then(([w, n, t]: [Wall, Notes, Tweaks]) => {
      setWall(w); setNotes(n); setTweaks(t);
    });
    const onHash = () => { setPage(pageFromHash()); setAppScreen(appScreenFromHash()); setSelected(null); setComposing(null); };
    addEventListener("hashchange", onHash);
    return () => removeEventListener("hashchange", onHash);
  }, []);
  // Claude Code on this machine, when Puzo was started inside a repository. A finished
  // mapping run has filled the wall, so load it again.
  const companion = useCompanion((r) => { if (r.kind === "map") fetch("/api/wall").then((x) => x.json()).then(setWall).catch(() => {}); });
  const [starting, setStarting] = useState(false);
  useEffect(() => { if (wall) document.title = `${wall.name} · ${page === "design" ? "Design system" : page === "app" ? "App" : "Screens"} · Puzo`; }, [wall, page]);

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

  /** Changes one CSS property on one element of a screen, or puts it back when the value is the original. */
  const editProp = useCallback((screenId: string, el: Element, prop: string, value: string, token?: string, st?: string) => {
    const selector = selectorOf(el);
    const r = el.getBoundingClientRect();
    const current = readProp(el as HTMLElement, prop);
    updateTweaks((prev) => {
      const i = prev.elements.findIndex((e) => e.screenId === screenId && e.selector === selector && e.state === st);
      const old = i >= 0 ? prev.elements[i] : { id: uid(), screenId, selector, ...labelOf(el), box: { x: r.left, y: r.top, width: r.width, height: r.height }, props: {}, state: st };
      const from = old.props[prop]?.from ?? current;
      const props = { ...old.props };
      if (value === from) delete props[prop]; else props[prop] = { from, to: value, token: old.props[prop]?.token ?? token };
      const elements = [...prev.elements];
      const next = { ...old, props };
      if (hasChanges(next)) { if (i >= 0) elements[i] = next; else elements.push(next); }
      else if (i >= 0) elements.splice(i, 1);
      return { ...prev, elements };
    });
  }, [updateTweaks]);
  const setProp = useCallback((prop: string, value: string, token?: string) => {
    if (selected) editProp(selected.screenId, selected.el, prop, value, token, activeState === "default" ? undefined : activeState);
  }, [selected, editProp, activeState]);
  // the ruler changes paddings and gaps, on the selection or on the element a gap belongs to
  const setSpacing = useCallback((el: Element, prop: string, value: string) => {
    if (selected) editProp(selected.screenId, el, prop, value);
  }, [selected, editProp]);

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

  // picking: a click on a screen selects the element; with the comment tool it also starts a note on it
  const onPick = useCallback((screenId: string, el: Element | null) => {
    if (!el) { setSelected(null); setComposing(null); return; }
    setSelected({ screenId, el });
    setFocused(screenId);
    if (tool === "comment") {
      const r = el.getBoundingClientRect();
      setComposing({ screenId, el, about: describe(el), box: { x: r.left, y: r.top, width: r.width, height: r.height } });
    } else { setComposing(null); setTab("design"); }
  }, [tool]);
  useEffect(() => { if (tool !== "comment") setComposing(null); }, [tool]);

  const changeNotes = useCallback((id: string, list: Note[]) => {
    setNotes((all) => { const next = { ...all }; if (list.length) next[id] = list; else delete next[id]; return next; });
    write(id, list);
  }, []);
  const saveNote = useCallback((text: string) => {
    const c = composing;
    if (!c) return;
    const list = notes[c.screenId] ?? [];
    if (c.noteId) changeNotes(c.screenId, list.map((n) => (n.id === c.noteId ? { ...n, comment: text } : n)));
    else if (c.el?.isConnected) changeNotes(c.screenId, [...list, noteFor(c.el, text)]);
    setComposing(null);
    setTab("changes");
  }, [composing, notes, changeNotes]);
  // a pin on a screen: a note opens for editing, a style change shows in the list
  const openPin = useCallback((pin: Pin) => {
    const note = (notes[pin.screenId] ?? []).find((n) => n.id === pin.id);
    setTab("changes");
    if (note) setComposing({ screenId: pin.screenId, box: pin.box, about: note.element, noteId: note.id, text: note.comment });
  }, [notes]);

  const goPage = useCallback((p: Page) => { location.hash = p === "design" ? "/design" : p === "app" ? `/app${appScreen ? `/${appScreen}` : ""}` : "/"; }, [appScreen]);
  const openApp = useCallback((id: string) => { location.hash = `/app/${id}`; }, []);
  // the hand belongs to the wall, browsing to the app
  // the app opens ready to click through; the wall opens ready to comment
  useEffect(() => { setTool((t) => (page === "app" ? "browse" : page === "screens" && t === "browse" ? "select" : t)); }, [page]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest?.("input, textarea, select, [contenteditable]") || e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (e.key === "/" && page === "screens") { e.preventDefault(); search.current?.focus(); }
      else if (k === "n") setTab((t) => (t === "changes" ? "design" : "changes"));
      else if (k === "c" && page !== "design") setTool("comment");
      else if (k === "v" && page !== "design") setTool("select");
      else if (k === "h" && page === "screens") setTool("hand");
      else if (k === "r" && page === "screens") setTool("ruler");
      // walk the tree the way Figma does: Enter goes in, Shift+Enter goes out, Tab goes to the next sibling
      else if (selected?.el.isConnected && (e.key === "Enter" || e.key === "Tab")) {
        const el = selected.el;
        const to = e.key === "Enter"
          ? (e.shiftKey ? (el.parentElement && el.parentElement.tagName !== "HTML" ? el.parentElement : null) : el.firstElementChild)
          : (e.shiftKey ? el.previousElementSibling : el.nextElementSibling);
        e.preventDefault();
        if (to && !/^(SCRIPT|STYLE)$/.test(to.tagName)) { setSelected({ screenId: selected.screenId, el: to }); setComposing(null); }
      }
      else if (k === "b" && page === "app") setTool("browse");
      else if (k === "d") goPage(page === "design" ? "screens" : "design");
      else if (e.key === "Escape") { setSelected(null); setComposing(null); }
    };
    addEventListener("keydown", onKey);
    // keys pressed inside a live frame arrive through the frame's window
    for (const { doc } of docs.current.values()) doc.defaultView?.addEventListener("keydown", onKey);
    return () => { removeEventListener("keydown", onKey); for (const { doc } of docs.current.values()) doc.defaultView?.removeEventListener("keydown", onKey); };
  }, [page, goPage, rev, selected]);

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
  const canRun = !!companion.status?.canRun;
  const busy = starting || companion.run?.status === "running";
  const startChanges = async () => {
    if (busy || !count) return;
    setStarting(true);
    try {
      const { text } = await buildPrompt(wall, notes, tweaks, tokens);
      const screens = list.length, tokenCount = Object.keys(tweaks.tokens).length, items = count - tokenCount;
      const label = `Puzo: ${[items && `${items} change${items === 1 ? "" : "s"} on ${screens} screen${screens === 1 ? "" : "s"}`, tokenCount && `${tokenCount} token change${tokenCount === 1 ? "" : "s"}`].filter(Boolean).join(" and ")}`;
      await companion.act("/api/run", { prompt: text, label });
    } finally { setStarting(false); }
  };
  const counts = new Map(list.map((e) => [e.s.id, e.items.length]));
  const tokenCount = Object.keys(tweaks.tokens).length;
  const embedded = window.self !== window.top;
  const appUrl = companion.status?.appUrl, repoName = companion.status?.repo?.fullName;
  const openScreen = (id: string, box?: { x: number; y: number; width: number; height: number }) => {
    setFocused(id);
    if (page !== "screens") goPage("screens");
    requestAnimationFrame(() => canvas.current?.focus(id, box));
  };
  const tools: { id: Tool; icon: IconName; label: string; key: string }[] = [
    ...(page === "app" ? [{ id: "browse" as Tool, icon: "playSolid" as IconName, label: "Browse (follow links)", key: "B" }] : []),
    { id: "select", icon: "selectSolid", label: "Select", key: "V" },
    { id: "comment", icon: "commentSolid", label: "Comment", key: "C" },
    ...(page === "screens" ? [
      { id: "ruler" as Tool, icon: "rulerSolid" as IconName, label: "Measure spacing", key: "R" },
      { id: "hand" as Tool, icon: "handSolid" as IconName, label: "Hand", key: "H" },
    ] : []),
  ];
  const inspector = selected && screen && selected.el.isConnected && (
    <Inspector el={selected.el} screenId={selected.screenId} screenName={screen.name} tokens={tokens ?? []} tweaks={tweaks} rev={rev}
      edited={selectedTweak?.props ?? {}}
      component={forced?.root ?? componentRoot(selected.el)}
      states={statesFor(forced?.root ?? componentRoot(selected.el))} state={activeState} onState={setState}
      onProp={setProp} onToken={setToken} onVariant={setVariant} onClose={() => setSelected(null)}
      onSelect={(el) => { setSelected({ screenId: selected.screenId, el }); setComposing(null); }}
      onReset={() => { const id = selectedTweak?.id; if (id) updateTweaks((p) => ({ ...p, elements: p.elements.filter((e) => e.id !== id) })); }} />
  );
  const toolButtons = tools.map((t) => (
    <button key={t.id} className="tool" aria-pressed={tool === t.id} onClick={() => setTool(t.id)} title={`${t.label} (${t.key})`} aria-label={t.label}>
      <Icon name={t.icon} size={18} className={t.id === "select" ? "flip" : ""} />
    </button>
  ));
  const composer = composing && {
    screenId: composing.screenId, box: composing.box,
    node: <NoteComposer key={composing.noteId ?? "new"} about={composing.about} initial={composing.text} onSave={saveNote} onCancel={() => setComposing(null)}
      onDelete={composing.noteId ? () => { changeNotes(composing.screenId, (notes[composing.screenId] ?? []).filter((n) => n.id !== composing.noteId)); setComposing(null); } : undefined} />,
  };

  return (
    <SwatchContext.Provider value={swatches}>
    <div className="app" data-page={page}>
      <aside className="side side-left" data-feedback-toolbar aria-label="Pages and screens">
        <header className="side-head">
          {embedded && appUrl
            ? <a className="icon-button small" href={`${appUrl}/projects`} target="_top" aria-label="Back to projects" title="Back to projects"><Icon name="back" size={16} /></a>
            : <span className="brand-mark"><Icon name="pin" size={14} /></span>}
          <strong className="side-title" title={repoName ?? wall.name}>{wall.name}</strong>
          {repoName && <a className="icon-button small" href={`https://github.com/${repoName}`} target="_blank" rel="noreferrer" aria-label="Open on GitHub" title="Open on GitHub"><Icon name="external" size={15} /></a>}
        </header>
        <nav className="pages" aria-label="Pages">
          <button aria-current={page === "screens" ? "page" : undefined} onClick={() => goPage("screens")}><Icon name="layers" size={15} /><span>Screens</span><span className="pages-n">{wall.screens.length}</span></button>
          <button aria-current={page === "app" ? "page" : undefined} onClick={() => goPage("app")} title="Walk through the app" disabled={!wall.screens.some((x) => x.snapshot)}><Icon name="desktop" size={15} /><span>App</span></button>
          <button aria-current={page === "design" ? "page" : undefined} onClick={() => goPage("design")} title="Design system (D)"><Icon name="palette" size={15} /><span>Design system</span>{tokenCount > 0 && <span className="count">{tokenCount}</span>}</button>
        </nav>
        {page === "screens"
          ? <ScreenList projects={projects} query={query} onQuery={setQuery} searchRef={search} active={selected?.screenId ?? focused} counts={counts} onOpen={(id) => openScreen(id)} onApp={openApp} />
          : <div ref={setLeftSlot} className="side-slot" />}
      </aside>

      <main className="stage">
        {page === "screens" ? (
          <>
            <Canvas ref={canvas} lay={lay} pins={pins} query={query} tool={tool} boost={tokenCount > 0} rev={rev}
              selected={selected} composer={composer} onFrame={onCanvasFrame} onPick={onPick} onApp={openApp} onSpacing={setSpacing}
              onPin={(id) => { const p = pins.find((x) => x.id === id); if (p) openPin(p); }} />
            <div className="dock" data-feedback-toolbar role="toolbar" aria-label="Tools">
              {toolButtons}
              <span className="dock-rule" />
              <button className="tool" onClick={() => canvas.current?.fit()} aria-label="Fit everything" title="Fit everything (0)"><Icon name="fitSolid" size={16} /></button>
            </div>
            {wall.screens.length === 0 && <EmptyWall canRun={canRun} status={companion.status} busy={!!busy} onMap={() => companion.act("/api/run/map")} />}
          </>
        ) : page === "app" ? (
          <>
            <AppView wall={wall} projects={projects} screenId={appScreen} tool={tool} rev={rev} pins={pins} fit={appFit} selected={selected} slot={leftSlot} composer={composer}
              onNavigate={openApp} onFrame={onFrame} onPick={onPick} onScale={noop} />
            <div className="dock" data-feedback-toolbar role="toolbar" aria-label="Tools">
              {toolButtons}
              <span className="dock-rule" />
              <button className="dock-zoom" onClick={() => setAppFit((f) => !f)} title={appFit ? "Show at actual size" : "Fit to the window"}>{appFit ? "Fit" : "Actual size"}</button>
            </div>
          </>
        ) : (
          <DesignSystem projects={projects} tokens={tokens} tweaks={tweaks} onToken={setToken} onFrame={onFrame} rev={rev} left={leftSlot} right={rightSlot} />
        )}
      </main>

      <aside className="side side-right" data-feedback-toolbar aria-label="Design and changes">
        <header className="side-head side-actions">
          <CopyButton count={count} onCopy={copy} quiet={canRun} />
          {canRun && (
            <button className="primary" onClick={startChanges} disabled={!count || busy} title="Claude Code makes these changes on a copy of your last commit">
              <span className="primary-content" key={starting ? "s" : "i"}><Icon name="playSolid" size={13} />{starting ? "Preparing…" : "Start changes"}</span>
            </button>
          )}
        </header>
        <div className="tabs" role="tablist" aria-label="Panel">
          <button role="tab" id="tab-design" aria-selected={tab === "design"} aria-controls="panel-design" onClick={() => setTab("design")}>Design</button>
          <button role="tab" id="tab-changes" aria-selected={tab === "changes"} aria-controls="panel-changes" onClick={() => setTab("changes")} title="Changes (N)">Changes{count > 0 && <span className="count">{count}</span>}</button>
        </div>
        <div className="side-body" role="tabpanel" id="panel-design" aria-labelledby="tab-design" hidden={tab !== "design"}>
          {page === "design" ? <div ref={setRightSlot} className="side-slot" /> : inspector || (
            <div className="empty">
              <span className="empty-mark"><Icon name="select" size={20} className="flip" /></span>
              <p>{wall.screens.length ? "Select an element on a screen to change its styles." : "Styles show up here once there are screens."}</p>
              {wall.screens.length > 0 && <p className="empty-keys"><kbd>V</kbd> Select <kbd>C</kbd> Comment <kbd>R</kbd> Measure</p>}
            </div>
          )}
        </div>
        <div className="side-body" role="tabpanel" id="panel-changes" aria-labelledby="tab-changes" hidden={tab !== "changes"}>
          <NotesPanel list={list} tweaks={tweaks}
            onOpen={(id, itemId) => openScreen(id, pins.find((x) => x.id === itemId)?.box)}
            onDeleteNote={(id, noteId) => changeNotes(id, (notes[id] ?? []).filter((n) => n.id !== noteId))}
            onDeleteTweak={(id) => updateTweaks((p) => ({ ...p, elements: p.elements.filter((e) => e.id !== id) }))}
            onResetToken={(name) => updateTweaks((p) => { const t = { ...p.tokens }; delete t[name]; return { ...p, tokens: t }; })}
            onTokens={() => { goPage("design"); setTab("design"); }} />
        </div>
        {companion.status?.repo && !canRun && wall.screens.length > 0 && (
          <section className="side-note" aria-label="Claude Code">
            <h3>Have Claude make these changes</h3>
            <ClaudeSetup claude={companion.status.claude} />
          </section>
        )}
        <RunPanel run={companion.run} error={companion.error}
          onCancel={() => companion.act("/api/run/cancel")}
          onPullRequest={() => companion.act("/api/run/pr")}
          onDismiss={() => { companion.clearError(); companion.act("/api/run/dismiss"); }} />
      </aside>
    </div>
    </SwatchContext.Provider>
  );
}
