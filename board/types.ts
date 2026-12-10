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
  /** Only on a screen that is on the plan but not captured (yet): see Wall.planned. */
  status?: "planned" | "capturing" | "failed" | "skipped";
  reason?: string;
};

export type Wall = {
  name: string; dir: string; projects: string[]; screens: Screen[];
  /** Screens on the plan that haven't landed: being captured, or couldn't be (with the reason). */
  planned?: Screen[];
  progress?: { total: number; done: number; failed: number; started?: boolean } | null;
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
  frame?: { boundingBox: Box }; reactComponents?: string; sourceFile?: string;  /** A resolved note is done: it leaves the prompt and waits under Resolved, where it can be reopened. */
  status?: "pending" | "resolved"; resolvedAt?: string; resolvedBy?: "human" | "agent";
};
export type Notes = Record<string, Note[]>;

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
