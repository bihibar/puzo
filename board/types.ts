export type Screen = {
  id: string;
  project: string;
  topic: string;
  name: string;
  caption: string;
  topicCaption: string;
  url: string;
  meta: Record<string, string>;
  w: number;
  h: number;
  dpr: number;
  snapshot: boolean;
  order: number;
  /** When it was captured (ms since epoch). Missing on walls made before this was recorded. */
  at?: number;
  /** Only on a screen that is on the plan but not captured (yet): see Wall.planned. "proposed" is a
   *  new page someone added on the board, which doesn't exist in the app yet (see NewPage). */
  status?: "planned" | "capturing" | "failed" | "skipped" | "proposed";
  /** a phone-size capture of the screen `of` (missing for desktop) */
  size?: "phone"; of?: string;
  /** nothing showed on the page when it was captured (still loading, or its backend was down) */
  empty?: boolean;
  /** it was opened at its address but ended up somewhere else (usually sign-in) */
  movedTo?: string;
  /** the page answered with this error status */
  httpStatus?: number;
  /** links on the screen to other pages of the app (pathname), and where they sit, in CSS px */
  links?: { to: string; x: number; y: number; w: number; h: number; text: string }[];
  reason?: string;
};

export type Wall = {
  name: string; dir: string; projects: string[]; screens: Screen[];
  /** Screens on the plan that haven't landed: being captured, or couldn't be (with the reason). */
  planned?: Screen[];
  progress?: { total: number; done: number; failed: number; started?: boolean } | null;
  /** the sizes the capture takes */
  sizes?: ("desktop" | "phone")[];
};

export type Topic = { name: string; caption: string; screens: Screen[] };
export type Project = { name: string; topics: Topic[] };

type Box = { x: number; y: number; width: number; height: number };

/** A note pinned to an element of a captured screen. Boxes are in the screen's own CSS pixels. */
export type Note = {
  id: string; x: number; y: number; comment: string; timestamp: number;
  /** how the element is named, e.g. `button "Save"` */
  element: string;
  /** a selector that finds it in the captured HTML */
  elementPath: string;
  screenBox?: Box; boundingBox?: Box;
  selectedText?: string; nearbyText?: string; cssClasses?: string; accessibility?: string;
  // filled in by older walls, whose notes were taken on the live app
  frame?: { boundingBox: Box }; reactComponents?: string; sourceFile?: string;
  /** What the note is about: one element (the default), the whole screen, or a new section to
   *  add next to the element, `place`d before or after it. */
  scope?: "element" | "page" | "section";
  place?: "before" | "after";  /** A resolved note is done: it leaves the prompt and waits under Resolved, where it can be reopened. */
  status?: "pending" | "resolved"; resolvedAt?: string; resolvedBy?: "human" | "agent";
};
export type Notes = Record<string, Note[]>;

/** A page that doesn't exist in the app yet, added on the board for an agent to build. */
export type NewPage = {
  id: string; project: string; topic: string; name: string;
  /** the address it should have, e.g. /settings/billing */
  path: string;
  /** what's on it, what it's for, and where it's reached from */
  description: string;
  /** the screen that links to it, for the flow and for the agent */
  from?: string;
  createdAt: number;
  status?: "pending" | "resolved";
};

export function group(wall: Wall): Project[] {
  const byProject = new Map<string, Map<string, Topic>>();
  for (const name of wall.projects) byProject.set(name, new Map());
  for (const s of wall.screens) {
    const topics = byProject.get(s.project) ?? byProject.set(s.project, new Map()).get(s.project)!;
    const t = topics.get(s.topic) ?? topics.set(s.topic, { name: s.topic, caption: "", screens: [] }).get(s.topic)!;
    if (!t.caption && s.topicCaption) t.caption = s.topicCaption;
    t.screens.push(s);
  }
  return [...byProject].filter(([, t]) => t.size).map(([name, t]) => ({ name, topics: [...t.values()] }));
}
