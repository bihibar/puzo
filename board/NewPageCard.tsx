import { useEffect, useRef, useState } from "react";
import type { NewPage } from "./types";

/**
 * Describes a page that doesn't exist yet: what it's called, its address, which group of screens
 * it belongs with, and what's on it. That description is all the agent has to build it from, so
 * the card asks for the content and where the page is reached from.
 */
export function NewPageCard({ page, topics, screens, onSave, onCancel, onDelete }: {
  page: NewPage;
  /** screens it can be linked from, for the flow */
  screens: { id: string; name: string }[];
  /** existing groups, as "Project › Topic", to put the page beside */
  topics: string[];
  onSave: (page: NewPage) => void; onCancel: () => void; onDelete?: () => void;
}) {
  const [name, setName] = useState(page.name);
  const [path, setPath] = useState(page.path);
  const [group, setGroup] = useState(`${page.project} › ${page.topic}`);
  const [description, setDescription] = useState(page.description);
  const [from, setFrom] = useState(page.from ?? "");
  const first = useRef<HTMLInputElement>(null);
  useEffect(() => { const t = window.setTimeout(() => { window.focus(); first.current?.focus(); first.current?.select(); }, 0); return () => clearTimeout(t); }, []);

  const ready = name.trim() && description.trim();
  const save = () => {
    if (!ready) return;
    const [project, topic] = group.includes("›") ? group.split("›").map((s) => s.trim()) : [page.project, group.trim() || page.topic];
    const p = path.trim();
    onSave({ ...page, name: name.trim(), path: p && !p.startsWith("/") ? `/${p}` : p, project: project || page.project, topic: topic || page.topic, description: description.trim(), from: from || undefined });
  };
  const keys = (e: React.KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === "Escape") onCancel();
    else if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); save(); }
  };

  return (
    <form className="composer-card page-card" onSubmit={(e) => { e.preventDefault(); save(); }} onKeyDown={keys}>
      <p className="composer-about">New page</p>
      <label className="page-field">
        <span>Name</span>
        <input ref={first} value={name} onChange={(e) => setName(e.target.value)} placeholder="Billing" onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") { e.preventDefault(); save(); } else if (e.key === "Escape") onCancel(); }} />
      </label>
      <div className="page-row">
        <label className="page-field">
          <span>Address</span>
          <input value={path} onChange={(e) => setPath(e.target.value)} placeholder="/settings/billing" spellCheck={false} />
        </label>
        <label className="page-field">
          <span>Goes with</span>
          <input value={group} onChange={(e) => setGroup(e.target.value)} list="page-groups" spellCheck={false} />
          <datalist id="page-groups">{topics.map((t) => <option key={t} value={t} />)}</datalist>
        </label>
      </div>
      <label className="page-field">
        <span>Linked from</span>
        <select className="page-select" value={from} onChange={(e) => setFrom(e.target.value)}>
          <option value="">Not linked yet</option>
          {screens.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      </label>
      <label className="page-field">
        <span>What's on it</span>
        <textarea rows={4} value={description} onChange={(e) => setDescription(e.target.value)}
          placeholder="What it's for, what's on it, and which page links to it. For a flow, say which step it is and where it leads." />
      </label>
      <footer>
        {onDelete && <button type="button" className="ghost" onClick={onDelete}>Delete</button>}
        <span className="composer-hint">⌘Enter to save</span>
        <button type="submit" className="primary" disabled={!ready}>{onDelete ? "Update" : "Add page"}</button>
      </footer>
    </form>
  );
}
