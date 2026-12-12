import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Canvas, type Box, type CanvasHandle, type Pin, type Tool } from "./Canvas";
import { DesignSystem } from "./DesignSystem";
import { AppView } from "./AppView";
import { SwatchContext, type Swatch } from "./ColorPicker";
import { Inspector } from "./Inspector";
import { NoteComposer, type Scope } from "./NoteComposer";
import { NewPageCard } from "./NewPageCard";
import { describe, noteFor, pageNote } from "./notes";
import { NotesPanel, type Resolved, type Suggestion } from "./NotesPanel";
import { Shortcuts } from "./Shortcuts";
import { Palette, type Command } from "./Palette";
import { Popover } from "./Popover";
import { MARK_RECTS } from "./logo-shapes";
import { Toast, type ToastMsg } from "./Toast";
import { ScreenList } from "./ScreenList";
import { CopyButton, copyText } from "./CopyButton";
import { Icon, type IconName } from "./icons";
import { layout } from "./layout";
import { boxOf, buildPrompt, entries, isResolved } from "./prompt";
import { useCompanion } from "./run";
import { ClaudeSetup, EmptyWall, MapStatus, RunPanel, UpdateNotice } from "./RunPanel";
import { fetchNotes, write } from "./store";
import { applyElements, applyTokens, emptyTweaks, fetchTweaks, hasChanges, labelOf, readProp, readTokens, saveTweaks, selectorOf, type Token, type Tweaks } from "./tweaks";
import type { VariantEdit } from "./variants";
import { componentRoot, forceState, statesFor, type StateId } from "./states";
import { group, type NewPage, type Note, type Notes, type Screen, type Wall } from "./types";

type Page = "screens" | "app" | "design";
const pageFromHash = (): Page => (location.hash.startsWith("#/design") ? "design" : location.hash.startsWith("#/app") ? "app" : "screens");
const appScreenFromHash = () => location.hash.match(/^#\/app\/([\w-]+)/)?.[1] ?? null;
const uid = () => Math.random().toString(36).slice(2, 10);

const noop = () => {};
const UNSAVED = "Couldn't save. Is Puzo still running?";

type SizeView = "desktop" | "phone" | "both";
const SIZE_LABEL: Record<SizeView, string> = { desktop: "Desktop", phone: "Phone", both: "Desktop and phone" };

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
  // on narrow windows a side panel slides in over the stage instead of having its own column
  const [panel, setPanel] = useState<"left" | "right" | null>(null);
  // the shortcuts sheet (at once from the keyboard, faded in from its button) and the undo toast
  const [help, setHelp] = useState<{ instant: boolean } | null>(null);
  const [toast, setToast] = useState<ToastMsg | null>(null);
  const closeHelp = useCallback(() => setHelp(null), []);
  // ⌘K: go to a screen or run an action by typing
  const [palette, setPalette] = useState(false);
  const closePalette = useCallback(() => setPalette(false), []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === "k") { e.preventDefault(); setPalette((v) => !v); } };
    addEventListener("keydown", onKey, true);
    return () => removeEventListener("keydown", onKey, true);
  }, []);
  const say = useCallback((text: string, undo?: () => void) => setToast({ id: Date.now(), text, undo }), []);
  // a save that fails (the puzo terminal was closed) says so, once while the toast is up, instead of looking saved
  const saved = useCallback((p: Promise<Response>) => {
    p.then((r) => r.ok, () => false).then((ok) => { if (!ok) setToast((t) => (t?.text === UNSAVED ? t : { id: Date.now(), text: UNSAVED })); });
  }, []);
  // the App and Design system pages put their own lists and editor into the side panels
  const [leftSlot, setLeftSlot] = useState<HTMLElement | null>(null);
  const [rightSlot, setRightSlot] = useState<HTMLElement | null>(null);
  const [searchSlot, setSearchSlot] = useState<HTMLElement | null>(null);
  const [query, setQuery] = useState("");
  const [rev, setRev] = useState(0);
  const [selected, setSelected] = useState<{ screenId: string; el: Element } | null>(null);
  // a note being written (`draft`, read off its element when picked) or edited (`noteId`), shown under `box` on its screen; `scopes`
  // are the kinds it can be (this element, a new section beside it, the whole page)
  const [composing, setComposing] = useState<{ screenId: string; box: Box; about: string; draft?: Note; noteId?: string; text?: string; scopes?: Scope[]; scope?: Scope; place?: "before" | "after" } | null>(null);
  // pages that don't exist yet, added on the board for an agent to build (pages.json in the wall)
  const [newPages, setNewPages] = useState<NewPage[]>([]);
  // items left out of the next prompt or run, by id (notes, style changes, tokens, new pages)
  const [skip, setSkip] = useState<Set<string>>(new Set());
  // what Claude's screen reviews suggested, per screen, until accepted or dismissed
  const [suggestions, setSuggestions] = useState<Record<string, Suggestion[]>>({});
  const loadSuggestions = useCallback(() => { fetch("/api/suggestions").then((r) => (r.ok ? r.json() : {})).then(setSuggestions).catch(() => {}); }, []);
  useEffect(loadSuggestions, [loadSuggestions]);
  const saveSuggestions = useCallback((next: Record<string, Suggestion[]>) => {
    setSuggestions(next);
    saved(fetch("/api/suggestions", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(next) }));
  }, [saved]);
  // the flow between screens, drawn as arrows (F)
  const [flows, setFlows] = useState(() => localStorage.getItem("puzo.flows") === "1");
  // the minimap in the corner (M)
  const [minimap, setMinimap] = useState(() => localStorage.getItem("puzo.minimap") === "1");
  useEffect(() => { localStorage.setItem("puzo.minimap", minimap ? "1" : "0"); }, [minimap]);
  useEffect(() => { localStorage.setItem("puzo.flows", flows ? "1" : "0"); }, [flows]);
  const [editingPage, setEditingPage] = useState<{ page: NewPage; fresh: boolean } | null>(null);
  useEffect(() => { fetch("/api/pages").then((r) => (r.ok ? r.json() : [])).then((l) => setNewPages(Array.isArray(l) ? l : [])).catch(() => {}); }, []);
  const savePages = useCallback((list: NewPage[]) => {
    setNewPages(list);
    saved(fetch("/api/pages", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(list) }));
  }, [saved]);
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
  const companion = useCompanion((r) => {
    if (r.kind === "map") fetch("/api/wall").then((x) => x.json()).then(setWall).catch(() => {});
    if (r.kind === "review") { loadSuggestions(); if (r.status === "done") setTab("changes"); }
  });
  // screens whose page or layout code changed since they were captured
  const staleList = companion.status?.updates?.stale;
  const staleSet = useMemo(() => new Set(staleList ?? []), [staleList]);
  const [starting, setStarting] = useState(false);
  // before and after: show the changed screens as the last run left them
  const [showAfter, setShowAfter] = useState(false);
  const after = companion.run?.kind === "changes" && companion.run.after ? companion.run.after : null;
  const afterView = useMemo(() => (after && showAfter ? { base: after.base, ids: new Set(after.ids) } : null), [after, showAfter]);
  // what the last changes run says it did with each item: shown on its pin and in Changes
  const runResults = useMemo(() => (companion.run?.kind === "changes" && companion.run.status === "done" ? companion.run.results ?? {} : {}), [companion.run]);
  useEffect(() => { if (wall) document.title = `${wall.name} · ${page === "design" ? "Design system" : page === "app" ? "App" : "Screens"} · Puzo`; }, [wall, page]);

  // which sizes the canvas shows: desktop, phone, or both side by side
  const [sizeView, setSizeView] = useState<SizeView>(() => (localStorage.getItem("puzo.size") as SizeView) || "desktop");
  useEffect(() => { localStorage.setItem("puzo.size", sizeView); }, [sizeView]);
  const [sizeMenu, setSizeMenu] = useState<HTMLElement | null>(null);
  const [shareMenu, setShareMenu] = useState<HTMLElement | null>(null);
  const shown = useMemo(() => {
    if (!wall) return null;
    const fits = (s: Screen) => sizeView === "both" || (sizeView === "phone" ? s.size === "phone" : !s.size);
    return { ...wall, screens: wall.screens.filter(fits), planned: wall.planned?.filter(fits) };
  }, [wall, sizeView]);
  const projects = useMemo(() => (shown ? group(shown) : []), [shown]);
  const mapping = companion.run?.kind === "map" && companion.run.status === "running";
  // While Claude maps the app the wall fills in as screens land: ask for it every second and a half.
  // It only changes (and redraws) when a screen arrives or the plan moves on.
  useEffect(() => {
    if (!mapping) return;
    let last = "";
    const t = setInterval(() => {
      fetch("/api/wall").then((r) => r.json()).then((w: Wall) => {
        const key = JSON.stringify([w.screens.map((x) => x.id), w.planned?.map((x) => x.id + x.status), w.progress]);
        if (key !== last) { last = key; setWall(w); }
      }).catch(() => { /* try again next tick */ });
    }, 1500);
    return () => clearInterval(t);
  }, [mapping]);
  // New pages still to build. One counts as built once a screen with its address (or its name, in
  // its group) has been captured, and then the captured screen takes its place.
  const pendingPages = useMemo(() => {
    if (!wall) return [];
    const pathOf = (u: string) => { try { return new URL(u, "http://x").pathname; } catch { return u; } };
    return newPages.filter((p) => p.status !== "resolved" && !wall.screens.some((s) => (p.path && pathOf(s.url) === p.path) || (s.project === p.project && s.topic === p.topic && s.name === p.name)));
  }, [wall, newPages]);
  // The canvas also shows what's on the plan but not captured yet. Before Claude has written a
  // plan, a few blank pages stand in for "finding your screens".
  const canvasProjects = useMemo(() => {
    if (!shown) return [];
    const planned = shown.planned ?? [];
    const ghosts: Screen[] = mapping && !shown.screens.length && !planned.length
      ? Array.from({ length: 6 }, (_, i) => ({ id: `ghost-${i}`, project: "Finding your screens", topic: "Reading the repository", name: "Looking for screens", caption: "", topicCaption: "", url: "", meta: {}, w: 1440, h: 900, dpr: 1, snapshot: false, order: i, status: "planned" as const }))
      : [];
    // new pages sit at the end of the group they go with, dashed, until the real page is captured
    const proposed: Screen[] = sizeView === "phone" ? [] : [...pendingPages, ...(editingPage?.fresh ? [editingPage.page] : [])].map((p) => ({
      id: p.id, project: p.project, topic: p.topic, name: p.name, caption: p.description, topicCaption: "", url: p.path, meta: {},
      w: 1440, h: 900, dpr: 1, snapshot: false, order: 1e15 + p.createdAt, status: "proposed" as const,
    }));
    if (!planned.length && !ghosts.length && !proposed.length) return projects;
    const screens = [...shown.screens, ...planned, ...ghosts, ...proposed].sort((a, b) => a.order - b.order);
    return group({ ...shown, projects: [...shown.projects, ...(ghosts.length ? ["Finding your screens"] : [])], screens });
  }, [shown, projects, mapping, pendingPages, editingPage, sizeView]);
  const lay = useMemo(() => layout(canvasProjects), [canvasProjects]);
  // what this mapping run has captured, newest first, for the filmstrip in the status bar
  const mapStart = companion.run?.kind === "map" ? companion.run.startedAt : null;
  const recentScreens = useMemo(() => (wall && mapStart ? wall.screens.filter((s) => (s.at ?? 0) >= mapStart).sort((a, b) => (b.at ?? 0) - (a.at ?? 0)).map((s) => ({ id: s.id, name: s.name, at: s.at ?? 0 })) : []), [wall, mapStart]);
  const list = useMemo(() => (wall ? entries(wall, notes, tweaks) : []), [wall, notes, tweaks]);
  const count = list.reduce((n, e) => n + e.items.length, 0) + Object.keys(tweaks.tokens).length + pendingPages.length;
  const resolved = useMemo<Resolved[]>(() => (wall ? wall.screens.flatMap((s) => (notes[s.id] ?? []).filter(isResolved).map((n) => ({ s, n })))
    .sort((a, b) => (b.n.resolvedAt ?? "").localeCompare(a.n.resolvedAt ?? "")) : []), [wall, notes]);
  const pins = useMemo<Pin[]>(() => list.flatMap(({ s, items }) => items.map((e): Pin | null => {
    const box = e.kind === "note" ? boxOf(e.n) : e.t.box;
    if (!box) return null;
    if (e.kind === "note") return { id: e.n.id, screenId: s.id, box, label: e.num, kind: "note", text: e.n.comment, scope: e.n.scope, place: e.n.place, result: runResults[e.n.id]?.status,
      detail: e.n.scope === "page" ? "Whole page" : e.n.scope === "section" ? `New section ${e.n.place ?? "after"} ${e.n.element}` : e.n.element };
    const changes = [...Object.keys(e.t.variants ?? {}), ...Object.keys(e.t.props)];
    return { id: e.t.id, screenId: s.id, box, label: e.num, kind: "tweak", result: runResults[e.t.id]?.status, text: `${e.t.label}${e.t.text ? ` “${e.t.text}”` : ""}`, detail: `${changes.length} style change${changes.length === 1 ? "" : "s"}: ${changes.join(", ")}` };
  }).filter((p): p is Pin => !!p)), [list, runResults]);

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
  const unsavedTweaks = useRef<Tweaks | null>(null);
  const updateTweaks = useCallback((fn: (t: Tweaks) => Tweaks) => {
    setTweaks((prev) => {
      const next = fn(prev);
      for (const { screenId, doc } of docs.current.values()) paint(doc, screenId, next);
      clearTimeout(saveTimer.current);
      unsavedTweaks.current = next;
      saveTimer.current = window.setTimeout(() => { unsavedTweaks.current = null; saved(saveTweaks(next)); }, 300);
      return next;
    });
    requestAnimationFrame(() => setRev((r) => r + 1));
  }, [paint, saved]);
  // a reload or close inside the 300 ms wait still saves the last change
  useEffect(() => {
    const flush = () => { clearTimeout(saveTimer.current); if (unsavedTweaks.current) saveTweaks(unsavedTweaks.current, true); unsavedTweaks.current = null; };
    addEventListener("pagehide", flush);
    return () => removeEventListener("pagehide", flush);
  }, []);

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
      // read the element now: by save time its screen may have scrolled out of view and dropped its live copy
      setComposing({ screenId, draft: noteFor(el, ""), about: describe(el), box: { x: r.left, y: r.top, width: r.width, height: r.height }, scopes: ["element", "section", "page"] });
    } else { setComposing(null); setTab("design"); }
  }, [tool]);
  useEffect(() => { if (tool !== "comment") setComposing(null); }, [tool]);

  const changeNotes = useCallback((id: string, list: Note[]) => {
    setNotes((all) => { const next = { ...all }; if (list.length) next[id] = list; else delete next[id]; return next; });
    saved(write(id, list));
  }, [saved]);
  // deleting and resolving can be undone from the toast (or with ⌘Z while it is up)
  const numOf = useCallback((id: string) => {
    for (const e of list) for (const it of e.items) if ((it.kind === "note" ? it.n.id : it.t.id) === id) return it.num;
    return "";
  }, [list]);
  const deleteNote = useCallback((screenId: string, noteId: string) => {
    const before = notes[screenId] ?? [];
    const at = before.findIndex((n) => n.id === noteId);
    if (at < 0) return;
    const gone = before[at], num = numOf(noteId);
    changeNotes(screenId, before.filter((n) => n.id !== noteId));
    say(`Deleted ${num ? `note ${num}` : "a resolved note"}`, () => setNotes((all) => {
      const l = [...(all[screenId] ?? [])]; l.splice(Math.min(at, l.length), 0, gone); saved(write(screenId, l)); return { ...all, [screenId]: l };
    }));
  }, [notes, numOf, changeNotes, say, saved]);
  const resolveNote = useCallback((screenId: string, noteId: string, done: boolean) => {
    const num = numOf(noteId);
    const flip = (to: boolean) => setNotes((all) => {
      const l = (all[screenId] ?? []).map((n) => (n.id !== noteId ? n : to
        ? { ...n, status: "resolved" as const, resolvedAt: new Date().toISOString(), resolvedBy: "human" as const }
        : { ...n, status: "pending" as const, resolvedAt: undefined, resolvedBy: undefined }));
      saved(write(screenId, l)); return { ...all, [screenId]: l };
    });
    flip(done);
    say(done ? `Resolved ${num}. It's out of the prompt` : "Reopened. It's back in the prompt", () => flip(!done));
  }, [numOf, say, saved]);
  const saveNote = useCallback((text: string, scope: Scope = "element", place: "before" | "after" = "after") => {
    const c = composing;
    if (!c) return;
    const list = notes[c.screenId] ?? [];
    const screen = wall?.screens.find((s) => s.id === c.screenId);
    if (c.noteId) changeNotes(c.screenId, list.map((n) => (n.id === c.noteId ? { ...n, comment: text, ...(n.scope === "section" ? { place } : {}) } : n)));
    else if (scope === "page" && screen) changeNotes(c.screenId, [...list, pageNote(screen, text)]);
    else if (c.draft) changeNotes(c.screenId, [...list, { ...c.draft, comment: text, timestamp: Date.now(), ...(scope === "section" ? { scope, place } : {}) }]);
    setComposing(null);
    setTab("changes");
  }, [composing, notes, changeNotes, wall]);
  // a note about a whole screen, from its name on the canvas
  // after a run: what Claude says is done leaves the list (notes resolve, style changes and new
  // pages are cleared since they're in the code now); blocked items stay, with the reason
  const clearDone = useCallback(() => {
    const ok = (id: string) => ["done", "already done", "no longer applies"].includes(runResults[id]?.status ?? "");
    setNotes((all) => {
      const next: Notes = {};
      for (const [sid, l] of Object.entries(all)) {
        const m = l.map((n) => (ok(n.id) ? { ...n, status: "resolved" as const, resolvedAt: new Date().toISOString(), resolvedBy: "agent" as const } : n));
        next[sid] = m; if (m.some((n, i) => n !== l[i])) saved(write(sid, m));
      }
      return next;
    });
    updateTweaks((p) => ({ tokens: Object.fromEntries(Object.entries(p.tokens).filter(([k]) => !ok(k))), elements: p.elements.filter((e) => !ok(e.id)) }));
    savePages(newPages.map((p) => (ok(p.id) ? { ...p, status: "resolved" as const } : p)));
    say(`Cleared ${Object.keys(runResults).filter(ok).length} done`);
  }, [runResults, updateTweaks, savePages, newPages, say, saved]);
  // a suggestion becomes a note: on its element when the screen is open and the selector finds it,
  // otherwise on the whole page, naming the element
  const acceptSuggestion = useCallback((screenId: string, sug: Suggestion) => {
    const screen = wall?.screens.find((s) => s.id === screenId);
    if (!screen) return;
    let el: Element | null = null;
    for (const { screenId: sid, doc } of docs.current.values()) if (sid === screenId && sug.selector) { try { el = doc.querySelector(sug.selector); } catch { /* not a valid selector */ } if (el) break; }
    const list = notes[screenId] ?? [];
    changeNotes(screenId, [...list, el ? noteFor(el, sug.comment) : pageNote(screen, sug.element ? `${sug.element}: ${sug.comment}` : sug.comment)]);
    saveSuggestions({ ...suggestions, [screenId]: (suggestions[screenId] ?? []).filter((x) => x.id !== sug.id) });
  }, [wall, notes, changeNotes, suggestions, saveSuggestions]);
  const notePage = useCallback((screenId: string) => {
    const s = wall?.screens.find((x) => x.id === screenId);
    if (!s) return;
    setSelected(null);
    setComposing({ screenId, box: { x: 0, y: 0, width: Math.min(s.w, 600), height: 0 }, about: "", scopes: ["page"], scope: "page" });
  }, [wall]);
  // a new page: it shows on the canvas at once, in the group of the screen in view, and opens its card
  const addPage = useCallback(() => {
    if (!wall) return;
    const near = wall.screens.find((s) => s.id === (selected?.screenId ?? focused)) ?? wall.screens[0];
    const page: NewPage = { id: `new-${Math.random().toString(36).slice(2, 10)}`, project: near?.project ?? "App", topic: near?.topic ?? "New pages", name: "New page", path: "", description: "", createdAt: Date.now() };
    setComposing(null); setSelected(null);
    setEditingPage({ page, fresh: true });
    requestAnimationFrame(() => requestAnimationFrame(() => canvas.current?.focus(page.id)));
  }, [wall, selected, focused]);
  const editPage = useCallback((id: string) => {
    const page = newPages.find((p) => p.id === id);
    if (page) { setComposing(null); setEditingPage({ page, fresh: false }); }
  }, [newPages]);
  // a pin on a screen: a note opens for editing, a style change shows in the list
  const openPin = useCallback((pin: Pin) => {
    const note = (notes[pin.screenId] ?? []).find((n) => n.id === pin.id);
    setTab("changes");
    if (note) setComposing({ screenId: pin.screenId, box: pin.box, about: note.element, noteId: note.id, text: note.comment, scopes: [note.scope ?? "element"], scope: note.scope ?? "element", place: note.place });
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
      else if (e.key === "?") setHelp((h) => (h ? null : { instant: true }));
      else if (k === "n") setTab((t) => (t === "changes" ? "design" : "changes"));
      else if (k === "c" && page !== "design") setTool("comment");
      else if (k === "v" && page !== "design") setTool("select");
      else if (k === "h" && page === "screens") setTool("hand");
      else if (k === "r" && page === "screens") setTool("ruler");
      else if (k === "p" && page === "screens") addPage();
      else if (k === "f" && page === "screens") setFlows((v) => !v);
      else if (k === "m" && page === "screens") setMinimap((v) => !v);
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
      else if (e.key === "Escape") { setPanel(null); setSelected(null); setComposing(null); setEditingPage(null); }
    };
    addEventListener("keydown", onKey);
    // keys pressed inside a live frame arrive through the frame's window
    for (const { doc } of docs.current.values()) doc.defaultView?.addEventListener("keydown", onKey);
    return () => { removeEventListener("keydown", onKey); for (const { doc } of docs.current.values()) doc.defaultView?.removeEventListener("keydown", onKey); };
  }, [page, goPage, rev, selected, addPage]);

  const swatches = useMemo<Swatch[]>(() => (tokens ?? []).filter((t) => t.kind === "color" || t.kind === "palette")
    .map((t) => ({
      name: t.name, value: tweaks.tokens[t.name]?.to && CSS.supports("color", tweaks.tokens[t.name].to) ? tweaks.tokens[t.name].to : t.resolved,
      group: t.kind === "palette" ? "palette" : "semantic", family: t.kind === "palette" ? t.group : undefined,
      ref: (tweaks.tokens[t.name]?.to ?? t.value).match(/^var\((--[\w-]+)\)$/)?.[1], raw: t.raw,
      mix: (tweaks.tokens[t.name]?.to ?? t.value).match(/^color-mix\(.*?var\((--[\w-]+)\)/)?.[1],
    })), [tokens, tweaks.tokens]);

  if (!wall) return <div className="loading" />;
  const screen = selected ? wall.screens.find((s) => s.id === selected.screenId) : null;
  // what goes into the prompt: everything open, less what was left out
  const sendNotes: Notes = Object.fromEntries(Object.entries(notes).map(([k, l]) => [k, l.filter((n) => !skip.has(n.id))]));
  const sendTweaks: Tweaks = { tokens: Object.fromEntries(Object.entries(tweaks.tokens).filter(([k]) => !skip.has(k))), elements: tweaks.elements.filter((e) => !skip.has(e.id)) };
  const sendPages = pendingPages.filter((p) => !skip.has(p.id));
  const sendCount = Math.max(0, count - [...skip].filter((id) => list.some((e) => e.items.some((it) => (it.kind === "note" ? it.n.id : it.t.id) === id)) || id in tweaks.tokens || pendingPages.some((p) => p.id === id)).length);
  /** The prompt's item numbers and the ids they stand for, so a run's report can be matched back. */
  const itemsOf = () => {
    const m: Record<string, string> = {};
    for (const e of entries(wall, sendNotes, sendTweaks)) for (const it of e.items) m[it.num] = it.kind === "note" ? it.n.id : it.t.id;
    Object.keys(sendTweaks.tokens).forEach((k, i) => { m[`D.${i + 1}`] = k; });
    sendPages.forEach((p, i) => { m[`P.${i + 1}`] = p.id; });
    return m;
  };
  const copy = async () => (await buildPrompt(wall, sendNotes, sendTweaks, tokens, undefined, sendPages)).text;
  const copyScreen = async (id: string) => (await buildPrompt(wall, notes, tweaks, tokens, id)).text;
  const canRun = !!companion.status?.canRun;
  const hasNotes = Object.values(notes).some((l) => l.some((n) => n.status !== "resolved"));
  // the screen a review would look at: the one selected on, or the one last opened
  const reviewTarget = wall.screens.find((s) => s.id === (selected?.screenId ?? focused)) ?? null;
  const busy = starting || companion.run?.status === "running" || companion.run?.pr?.status === "opening";
  const startChanges = async () => {
    if (busy || !sendCount) return;
    setStarting(true);
    try {
      const { text } = await buildPrompt(wall, sendNotes, sendTweaks, tokens, undefined, sendPages);
      const sent = entries(wall, sendNotes, sendTweaks);
      const screens = sent.length, tokenCount = Object.keys(sendTweaks.tokens).length, pageCount = sendPages.length, items = sent.reduce((n, e) => n + e.items.length, 0);
      const label = `Puzo: ${[items && `${items} change${items === 1 ? "" : "s"} on ${screens} screen${screens === 1 ? "" : "s"}`, pageCount && `${pageCount} new page${pageCount === 1 ? "" : "s"}`, tokenCount && `${tokenCount} token change${tokenCount === 1 ? "" : "s"}`].filter(Boolean).join(" and ")}`;
      const pathOf = (u: string) => { try { return new URL(u, "http://x").pathname; } catch { return "/"; } };
      const shots = [...sent.map((e) => ({ project: e.s.project, topic: e.s.topic, name: e.s.name, path: pathOf(e.s.url) })), ...sendPages.filter((p) => p.path).map((p) => ({ project: p.project, topic: p.topic, name: p.name, path: p.path }))];
      setShowAfter(false);
      await companion.act("/api/run", { prompt: text, label, items: itemsOf(), screens: shots });
    } finally { setStarting(false); }
  };
  const counts = new Map(list.map((e) => [e.s.id, e.items.length]));
  const tokenCount = Object.keys(tweaks.tokens).length;
  const embedded = window.self !== window.top;
  const appUrl = companion.status?.appUrl, repoName = companion.status?.repo?.fullName;
  const openScreen = (id: string, box?: { x: number; y: number; width: number; height: number }) => {
    setFocused(id);
    setPanel(null);
    if (page !== "screens") goPage("screens");
    requestAnimationFrame(() => canvas.current?.focus(id, box));
  };
  /** everything ⌘K can do: the actions that make sense right now, then every screen */
  const commands = (): Command[] => {
    const a: Command[] = [];
    const act = (id: string, label: string, run: () => void, keys?: string) => a.push({ id, label, group: "Actions", run, keys });
    if (page === "screens") {
      act("page", "Add a new page", addPage, "P");
      act("flows", flows ? "Hide flows between screens" : "Show flows between screens", () => setFlows((v) => !v), "F");
      act("minimap", minimap ? "Hide the minimap" : "Show the minimap", () => setMinimap((v) => !v), "M");
      act("fit", "Fit everything", () => canvas.current?.fit(), "0");
    }
    act("changes", tab === "changes" ? "Show design" : "Show changes", () => setTab((t) => (t === "changes" ? "design" : "changes")), "N");
    if (page !== "screens") act("go-screens", "Go to Screens", () => goPage("screens"));
    if (page !== "app" && wall.screens.some((s) => s.snapshot)) act("go-app", "Go to App", () => goPage("app"));
    if (page !== "design") act("go-design", "Go to Design system", () => goPage("design"), "D");
    act("copy", "Copy the prompt", () => { copyText(copy()).catch(() => say("Couldn't copy the prompt")); });
    act("help", "Keyboard shortcuts", () => setHelp({ instant: true }), "?");
    if (wall.screens.length) {
      const download = (q: string) => { const a = document.createElement("a"); a.href = `/api/export${q}`; a.download = ""; a.click(); };
      if (hasNotes) act("share-notes", "Export a share file: screens with notes", () => download("?only=notes"));
      act("share-all", "Export a share file: every screen", () => download(""));
    }
    // what starts Claude comes last, so an Enter with nothing typed never starts a run
    if (canRun && !busy && reviewTarget) act("review", `Review “${reviewTarget.name}” with Claude`, () => { setTab("changes"); void companion.act("/api/run/review", { screenId: reviewTarget.id }); });
    if (canRun && !busy && companion.status?.updates) act("update", "Update canvas", () => { goPage("screens"); void companion.act("/api/run/update"); });
    if (canRun && !busy && !wall.screens.length) act("map", "Map screens", () => { void companion.act("/api/run/map"); });
    if (canRun && sendCount && !busy) act("start", `Start changes (${sendCount})`, () => { void startChanges(); });
    const sc: Command[] = wall.screens.map((s) => ({ id: `s-${s.id}`, label: s.size === "phone" ? `${s.name} (phone)` : s.name, hint: `${s.project} › ${s.topic}`, group: "Screens", run: () => openScreen(s.id) }));
    return [...a, ...sc];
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
  // shown only at the widths where a panel has left the grid (see styles.css)
  const panelButtons = (
    <>
      <button className="tool panel-toggle for-left" aria-pressed={panel === "left"} onClick={() => setPanel((p) => (p === "left" ? null : "left"))} aria-label="Screens and pages" title="Screens and pages"><Icon name="layers" size={17} /></button>
      <button className="tool panel-toggle for-right" aria-pressed={panel === "right"} onClick={() => setPanel((p) => (p === "right" ? null : "right"))} aria-label={`Design and changes${count ? `, ${count} changes` : ""}`} title="Design and changes"><Icon name="notes" size={17} />{count > 0 && <span className="tool-count">{count}</span>}</button>
    </>
  );
  const toolButtons = tools.map((t) => (
    <button key={t.id} className="tool" aria-pressed={tool === t.id} onClick={() => setTool(t.id)} title={`${t.label} (${t.key})`} aria-label={t.label}>
      <Icon name={t.icon} size={18} className={t.id === "select" ? "flip" : ""} />
    </button>
  ));
  const topics = [...new Set(wall.screens.map((s) => `${s.project} › ${s.topic}`))];
  const composer = editingPage ? {
    screenId: editingPage.page.id, box: { x: 120, y: 120, width: 600, height: 0 },
    node: <NewPageCard key={editingPage.page.id} page={editingPage.page} topics={topics} screens={wall.screens.map((s) => ({ id: s.id, name: `${s.topic} › ${s.name}` }))}
      onSave={(p) => { savePages(editingPage.fresh ? [...newPages, p] : newPages.map((x) => (x.id === p.id ? p : x))); setEditingPage(null); setTab("changes"); }}
      onCancel={() => setEditingPage(null)}
      onDelete={editingPage.fresh ? undefined : () => { const gone = editingPage.page; savePages(newPages.filter((x) => x.id !== gone.id)); setEditingPage(null); say(`Deleted the new page “${gone.name}”`, () => savePages([...newPages])); }} />,
  } : composing && {
    screenId: composing.screenId, box: composing.box,
    node: <NoteComposer key={composing.noteId ?? `new-${composing.scopes?.join()}`} about={composing.about} initial={composing.text}
      scopes={composing.scopes} scope={composing.scope} place={composing.place} onSave={saveNote} onCancel={() => setComposing(null)}
      onDelete={composing.noteId ? () => { deleteNote(composing.screenId, composing.noteId!); setComposing(null); } : undefined} />,
  };

  return (
    <SwatchContext.Provider value={swatches}>
    <div className="app" data-page={page} data-panel={panel ?? undefined}>
      <button className="side-scrim" aria-label="Close panel" tabIndex={-1} onClick={() => setPanel(null)} />
      <aside className="side side-left" aria-label="Pages and screens">
        <header className="side-head">
          {embedded && appUrl
            ? <a className="icon-button small" href={`${appUrl}/projects`} target="_top" aria-label="Back to projects" title="Back to projects"><Icon name="back" size={16} /></a>
            : <a className="brand-link" href="#/projects" aria-label="All projects" title="All projects"><svg className="brand-mark" viewBox="0 6.9 135 112.2" aria-hidden>{MARK_RECTS.map(([x, y, w, h]) => <rect key={`${x}-${y}`} x={x} y={y} width={w} height={h} />)}</svg></a>}
          <strong className="side-title" title={repoName ?? wall.name}>{wall.name}</strong>
          {repoName && <a className="icon-button small" href={`https://github.com/${repoName}`} target="_blank" rel="noreferrer" aria-label="Open on GitHub" title="Open on GitHub"><Icon name="external" size={15} /></a>}
        </header>
        {page === "screens" && <div ref={setSearchSlot} className="search-slot" />}
        <nav className="pages" aria-label="Pages">
          <button aria-current={page === "screens" ? "page" : undefined} onClick={() => goPage("screens")}><Icon name="layers" size={15} /><span>Screens</span><span className="pages-n">{wall.screens.length}</span></button>
          <button aria-current={page === "app" ? "page" : undefined} onClick={() => goPage("app")} title="Walk through the app" disabled={!wall.screens.some((x) => x.snapshot)}><Icon name="desktop" size={15} /><span>App</span></button>
          <button aria-current={page === "design" ? "page" : undefined} onClick={() => goPage("design")} title="Design system (D)"><Icon name="palette" size={15} /><span>Design system</span>{tokenCount > 0 && <span className="count">{tokenCount}</span>}</button>
        </nav>
        {page === "screens"
          ? <ScreenList projects={projects} query={query} onQuery={setQuery} searchRef={search} searchSlot={searchSlot} active={selected?.screenId ?? focused} counts={counts} onOpen={(id) => openScreen(id)} onApp={openApp} />
          : <div ref={setLeftSlot} className="side-slot" />}
      </aside>

      <main className="stage">
        {page === "screens" ? (
          <>
            <Canvas ref={canvas} lay={lay} pins={pins} query={query} tool={tool} boost={tokenCount > 0} rev={rev}
              selected={selected} composer={composer} onFrame={onCanvasFrame} onPick={onPick} onApp={openApp} onSpacing={setSpacing}
              onPageNote={notePage} onProposed={editPage} afterView={afterView} stale={staleSet}
              flows={flows} minimap={minimap} extraLinks={pendingPages.filter((p) => p.from).map((p) => ({ from: p.from!, to: p.id }))}
              onPin={(id) => { const p = pins.find((x) => x.id === id); if (p) openPin(p); }} />
            <div className="dock" role="toolbar" aria-label="Tools">
              {panelButtons}
              {toolButtons}
              <button className="tool" onClick={addPage} aria-label="New page" title="New page (P)"><Icon name="plusSolid" size={16} /></button>
              <button className="tool" onClick={() => setFlows((v) => !v)} aria-pressed={flows} aria-label="Show flows" title="Show flows between screens (F)"><Icon name="forward" size={17} /></button>
              <button className="tool" onClick={(e) => { const t = e.currentTarget; setSizeMenu((m) => (m ? null : t)); }} aria-expanded={!!sizeMenu} aria-haspopup="dialog"
                aria-label={`Sizes: ${SIZE_LABEL[sizeView]}`} title={`Sizes: ${SIZE_LABEL[sizeView]}`}><Icon name={sizeView === "desktop" ? "desktop" : "smartphone"} size={17} /></button>
              {sizeMenu && (
                <Popover anchor={sizeMenu} label="Sizes" width={232} onClose={() => setSizeMenu(null)}>
                  <div className="size-menu" role="radiogroup" aria-label="Show">
                    {(["desktop", "phone", "both"] as SizeView[]).map((v) => (
                      <button key={v} role="radio" aria-checked={sizeView === v} className="size-option" onClick={() => { setSizeView(v); setSizeMenu(null); requestAnimationFrame(() => canvas.current?.fit()); }}>
                        <Icon name={v === "desktop" ? "desktop" : "smartphone"} size={15} />{SIZE_LABEL[v]}
                        {sizeView === v && <Icon name="check" size={14} className="size-check" />}
                      </button>
                    ))}
                    {!wall.sizes?.includes("phone") ? (
                      <div className="size-note">
                        <p>{wall.screens.some((s) => s.size === "phone") ? "Phone sizes aren't captured on updates." : "Phone sizes aren't captured yet."} Claude captures every screen again at a phone's width (390 px).</p>
                        <button className="secondary" disabled={!canRun || !!busy} onClick={async () => {
                          await fetch("/api/sizes", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ phone: true }) });
                          setSizeMenu(null); setSizeView("both"); fetch("/api/wall").then((x) => x.json()).then(setWall).catch(() => {});
                          void companion.act("/api/run/update");
                        }}>Capture phone sizes</button>
                      </div>
                    ) : (
                      <button className="size-off" onClick={async () => {
                        await fetch("/api/sizes", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ phone: false }) });
                        fetch("/api/wall").then((x) => x.json()).then(setWall).catch(() => {}); setSizeMenu(null);
                      }}>Stop capturing phone sizes</button>
                    )}
                  </div>
                </Popover>
              )}
              <span className="dock-rule" />
              <button className="tool" onClick={() => canvas.current?.fit()} aria-label="Fit everything" title="Fit everything (0)"><Icon name="fitSolid" size={16} /></button>
              <button className="tool" onClick={() => setHelp({ instant: false })} aria-label="Keyboard shortcuts" title="Keyboard shortcuts (?)"><Icon name="question" size={17} /></button>
            </div>
            <Toast msg={toast} onDone={() => setToast(null)} />
            {companion.run?.kind === "map" ? (
              <MapStatus run={companion.run} recent={recentScreens} onOpen={(id) => canvas.current?.focus(id)} progress={wall.progress ?? null} error={companion.error}
                onCancel={() => companion.act("/api/run/cancel")} onRetry={() => companion.act("/api/run/map")}
                onDismiss={() => { companion.clearError(); companion.act("/api/run/dismiss"); }}
                onShowMissed={() => { const m = wall.planned?.find((x) => x.status === "failed" || x.status === "skipped"); if (m) canvas.current?.focus(m.id); }} />
            ) : null}
            {wall.screens.length === 0 && !mapping && !wall.planned?.length && <EmptyWall canRun={canRun} status={companion.status} busy={!!busy} onMap={() => companion.act("/api/run/map")} />}
          </>
        ) : page === "app" ? (
          <>
            {wall.screens.some((s) => s.snapshot) ? (
              <AppView wall={wall} projects={projects} screenId={appScreen} tool={tool} rev={rev} pins={pins} fit={appFit} selected={selected} slot={leftSlot} composer={composer}
                onNavigate={openApp} onFrame={onFrame} onPick={onPick} onScale={noop} />
            ) : (
              <div className="empty-wall">
                <span className="empty-mark"><Icon name="desktop" size={22} /></span>
                <h2>No captured screens yet</h2>
                <p>Once a screen is captured, you can walk through it here like the real app.</p>
                <button className="secondary" onClick={() => goPage("screens")}>Go to Screens</button>
              </div>
            )}
            <div className="dock" role="toolbar" aria-label="Tools">
              {panelButtons}
              {toolButtons}
              <span className="dock-rule" />
              <button className="dock-zoom" onClick={() => setAppFit((f) => !f)} title={appFit ? "Show at actual size" : "Fit to the window"}>{appFit ? "Fit" : "Actual size"}</button>
              <button className="tool" onClick={() => setHelp({ instant: false })} aria-label="Keyboard shortcuts" title="Keyboard shortcuts (?)"><Icon name="question" size={17} /></button>
            </div>
            <Toast msg={toast} onDone={() => setToast(null)} />
          </>
        ) : (
          <>
            <DesignSystem projects={projects} tokens={tokens} tweaks={tweaks} onToken={setToken} onFrame={onFrame} rev={rev} left={leftSlot} right={rightSlot} />
            <div className="dock dock-panels" role="toolbar" aria-label="Panels">{panelButtons}</div>
            <Toast msg={toast} onDone={() => setToast(null)} />
          </>
        )}
      </main>

      <aside className="side side-right" aria-label="Design and changes">
        <header className="side-head side-actions">
          <button className="icon-button" onClick={(e) => { const t = e.currentTarget; setShareMenu((m) => (m ? null : t)); }} disabled={!wall.screens.length}
            aria-expanded={!!shareMenu} aria-haspopup="dialog" aria-label="Export a share file" title="Export a share file"><Icon name="share" size={16} /></button>
          {shareMenu && (
            <Popover anchor={shareMenu} label="Export a share file" width={256} onClose={() => setShareMenu(null)}>
              <div className="size-menu">
                <p className="share-intro">One HTML file with the screens and their notes. It's saved to your computer; send it however you like.</p>
                <a className="size-option" href="/api/export?only=notes" download onClick={() => setShareMenu(null)} aria-disabled={!hasNotes || undefined}>
                  <Icon name="comment" size={15} />Screens with notes
                </a>
                <a className="size-option" href="/api/export" download onClick={() => setShareMenu(null)}>
                  <Icon name="layers" size={15} />Every screen
                </a>
              </div>
            </Popover>
          )}
          <CopyButton count={sendCount} onCopy={copy} quiet={canRun} />
          {canRun && (
            <button className="primary" onClick={startChanges} disabled={!sendCount || busy} title="Claude Code makes these changes on a copy of your last commit">
              <span className="primary-content" key={starting ? "s" : "i"}><Icon name="playSolid" size={13} />{starting ? "Preparing…" : "Start changes"}</span>
            </button>
          )}
        </header>
        {canRun && companion.status?.updates && wall.screens.length > 0 && companion.run?.status !== "running" && (
          <UpdateNotice updates={companion.status.updates} status={companion.status} busy={!!busy} onUpdate={() => { goPage("screens"); companion.act("/api/run/update"); }} />
        )}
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
              {canRun && reviewTarget && (
                <button className="secondary review-button" disabled={!!busy} onClick={() => companion.act("/api/run/review", { screenId: reviewTarget.id })}>
                  Review “{reviewTarget.name}” with Claude
                </button>
              )}
            </div>
          )}
        </div>
        <div className="side-body" role="tabpanel" id="panel-changes" aria-labelledby="tab-changes" hidden={tab !== "changes"}>
          <NotesPanel list={list} resolved={resolved} tweaks={tweaks} visible={tab === "changes"} onCopyScreen={copyScreen}
            newPages={pendingPages} onOpenPage={(id) => { openScreen(id); editPage(id); }}
            suggestions={wall.screens.filter((s) => suggestions[s.id]?.length).map((s) => ({ s, items: suggestions[s.id] }))}
            onAccept={acceptSuggestion} onDismissSuggestion={(sid, id) => saveSuggestions({ ...suggestions, [sid]: (suggestions[sid] ?? []).filter((x) => x.id !== id) })}
            skip={skip} results={runResults}
            onToggle={(id) => setSkip((sk) => { if (id === null) return sk.size ? new Set() : new Set([...list.flatMap((e) => e.items.map((it) => (it.kind === "note" ? it.n.id : it.t.id))), ...Object.keys(tweaks.tokens), ...pendingPages.map((p) => p.id)]); const n = new Set(sk); if (n.has(id)) n.delete(id); else n.add(id); return n; })}
            onDeletePage={(id) => { const gone = newPages.find((p) => p.id === id); savePages(newPages.filter((p) => p.id !== id)); if (gone) say(`Deleted the new page “${gone.name}”`, () => savePages([...newPages])); }}
            onOpen={(id, itemId) => openScreen(id, pins.find((x) => x.id === itemId)?.box)}
            onDeleteNote={deleteNote} onResolve={resolveNote}
            onDeleteTweak={(id) => {
              const t = tweaks.elements.find((e) => e.id === id), num = numOf(id);
              updateTweaks((p) => ({ ...p, elements: p.elements.filter((e) => e.id !== id) }));
              if (t) say(`Undid change ${num}`, () => updateTweaks((p) => ({ ...p, elements: [...p.elements, t] })));
            }}
            onResetToken={(name) => {
              const was = tweaks.tokens[name];
              updateTweaks((p) => { const t = { ...p.tokens }; delete t[name]; return { ...p, tokens: t }; });
              if (was) say(`Reset ${name}`, () => updateTweaks((p) => ({ ...p, tokens: { ...p.tokens, [name]: was } })));
            }}
            onTokens={() => { goPage("design"); setTab("design"); }} />
        </div>
        {companion.status?.repo && !canRun && wall.screens.length > 0 && (
          <section className="side-note" aria-label="Claude Code">
            <h3>Have Claude make these changes</h3>
            <ClaudeSetup claude={companion.status.claude} />
          </section>
        )}
        <RunPanel run={companion.run?.kind === "map" ? null : companion.run} error={companion.run?.kind === "map" ? null : companion.error}
          onCancel={() => companion.act("/api/run/cancel")}
          onPullRequest={() => companion.act("/api/run/pr")}
          onDismiss={() => { companion.clearError(); companion.act("/api/run/dismiss"); }}
          onClearDone={clearDone} showAfter={showAfter} onShowAfter={(v) => { setShowAfter(v); if (v && after?.ids[0]) { goPage("screens"); requestAnimationFrame(() => canvas.current?.focus(after.ids[0])); } }} />
      </aside>
      <Shortcuts open={!!help} instant={!!help?.instant} onClose={closeHelp} />
      <Palette open={palette} onClose={closePalette} commands={palette ? commands() : []} />
    </div>
    </SwatchContext.Provider>
  );
}
