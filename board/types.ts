import type { Annotation } from "agentation";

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
};

export type Wall = { name: string; dir: string; projects: string[]; screens: Screen[] };

export type Topic = { name: string; caption: string; screens: Screen[] };
export type Project = { name: string; topics: Topic[] };

export type Note = Annotation & { screenBox?: { x: number; y: number; width: number; height: number } };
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
