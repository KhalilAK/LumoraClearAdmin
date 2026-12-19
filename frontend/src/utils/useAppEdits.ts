import { useEffect, useRef, useState } from "react";
import { api, ApiError, type DesignChanges, type DesignVersion, type ItemEdit } from "../api/client";
import { DEFAULT_BOX } from "../config/editor";
import { darkPalette, lightPalette } from "../theme/colors";

export type Mode = "light" | "dark";
export type Value = string | number | string[] | ItemEdit | null;

// Every editable value has a path: "colors/light/text", "box/dark/borderRadius",
// "order/dashboard" or "content/login/loginButton". The first two parts name
// the record it is saved in. Two kinds are saved together in one record:
// "item/<key>" is one text, box or button, and "texts/<original wording>" is
// that wording everywhere. Both are null when not edited.
type Values = Record<string, Value>;

interface History {
  edits: Values;
  past: Values[];
  lastPath: string | null; // so typing a word undoes in one step
}

const NO_HISTORY: History = { edits: {}, past: [], lastPath: null };
const DEFAULT_COLORS = { light: lightPalette, dark: darkPalette };
const MODES: Mode[] = ["light", "dark"];

// Unsaved edits are kept here, so opening another page doesn't lose them.
let kept: History = NO_HISTORY;

const same = (a: Value | undefined, b: Value | undefined) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const isDesign = (path: string) => path.startsWith("item/") || path.startsWith("texts/");
export const recordOf = (path: string) => (isDesign(path) ? "design/live" : path.split("/").slice(0, 2).join("/"));

// { items, texts } from every "item/..." and "texts/..." value.
export function designFrom(values: Values): DesignChanges {
  const pick = (kind: string) =>
    Object.fromEntries(
      Object.entries(values)
        .filter(([path]) => path.startsWith(kind))
        .map(([path, value]) => [path.slice(kind.length), value])
    );
  return { items: pick("item/") as DesignChanges["items"], texts: pick("texts/") as DesignChanges["texts"] };
}

async function loadSaved(): Promise<{ saved: Values; draft: Values | null; canDesign: boolean }> {
  const [colors, box, dashboard, profileTabs, content, design] = await Promise.all([
    api.getThemeColors(),
    api.getCardStyle(),
    api.getDashboardLayout(),
    api.getPageLayout("profileTabs"),
    api.getAllPageContent(),
    api.getDesign(),
  ]);
  const saved: Values = { "order/dashboard": dashboard.order, "order/profileTabs": profileTabs.order };
  const add = (record: string, defaults: object, row: object | null) => {
    for (const [key, fallback] of Object.entries(defaults)) {
      saved[`${record}/${key}`] = (row as Record<string, Value> | null)?.[key] ?? fallback;
    }
  };
  for (const mode of MODES) {
    add(`colors/${mode}`, DEFAULT_COLORS[mode], colors[mode]);
    add(`box/${mode}`, DEFAULT_BOX[mode], box[mode]);
  }
  for (const [page, texts] of Object.entries(content)) {
    for (const [key, text] of Object.entries(texts)) saved[`content/${page}/${key}`] = text;
  }
  for (const [key, item] of Object.entries(design.items)) saved[`item/${key}`] = item;
  for (const [original, text] of Object.entries(design.texts)) saved[`texts/${original}`] = text;
  return { saved, draft: design.draft as Values | null, canDesign: design.available };
}

export function useAppEdits() {
  const [saved, setSaved] = useState<Values | null>(null);
  const [history, setHistory] = useState<History>(kept);
  const [canDesign, setCanDesign] = useState(false);
  const [versions, setVersions] = useState<DesignVersion[]>([]);
  const [draftSaved, setDraftSaved] = useState<string | null>(null); // the edits in the saved draft
  const [saving, setSaving] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);
  const { edits } = history;

  useEffect(() => {
    kept = history;
  }, [history]);

  useEffect(() => {
    let cancelled = false;
    loadSaved()
      .then(({ saved: values, draft, canDesign: ready }) => {
        if (cancelled) return;
        setSaved(values);
        setCanDesign(ready);
        if (!draft) return;
        // Carry on from the draft, unless there's newer work in this tab.
        const open = Object.fromEntries(Object.entries(draft).filter(([path, value]) => !same(value, values[path])));
        setDraftSaved(JSON.stringify(open));
        setHistory((prev) => (Object.keys(prev.edits).length || prev.past.length ? prev : { ...NO_HISTORY, edits: open }));
      })
      .catch((err) => !cancelled && setError(err instanceof ApiError ? err.message : "Couldn't load the app's settings"));
    api
      .getVersions()
      .then((list) => !cancelled && setVersions(list))
      .catch(() => {}); // only the list of older versions is missing
    return () => {
      cancelled = true;
    };
  }, []);

  const draftIsCurrent = draftSaved !== null && draftSaved === JSON.stringify(edits);
  const dirty = Object.keys(edits).length > 0 && !draftIsCurrent;
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  // `original` is what the app shows for text that was never customized.
  function set(changes: Values, original: Values = {}) {
    const paths = Object.keys(changes);
    const step = paths.length === 1 ? paths[0] : null;
    setJustSaved(false);
    setHistory((prev) => {
      const next = { ...prev.edits };
      for (const path of paths) {
        if (same(changes[path], saved?.[path] ?? original[path])) delete next[path];
        else next[path] = changes[path];
      }
      const continues = step !== null && step === prev.lastPath;
      return { edits: next, past: continues ? prev.past : [...prev.past, prev.edits], lastPath: step };
    });
  }

  function undo() {
    setHistory((prev) => (prev.past.length ? { edits: prev.past[prev.past.length - 1], past: prev.past.slice(0, -1), lastPath: null } : prev));
  }

  function discard() {
    setHistory((prev) => ({ edits: {}, past: [...prev.past, prev.edits], lastPath: null }));
  }

  const reason = (err: unknown) => (err instanceof ApiError ? err.message : "Something went wrong");

  async function saveDraft() {
    const sent = edits;
    setSaving(true);
    setError(null);
    try {
      await api.putDesignDraft(sent);
      setDraftSaved(JSON.stringify(sent));
    } catch (err) {
      setError(`The draft wasn't saved: ${reason(err)}`);
    }
    setSaving(false);
  }

  // Puts an older version back as unpublished changes, so it can be checked first.
  async function restore(id: string) {
    if (!saved) return;
    setError(null);
    try {
      const version = (await api.getVersion(id)) as Values;
      const addedSince = Object.keys(saved).filter((path) => isDesign(path) && !(path in version));
      const target: Values = { ...version, ...Object.fromEntries(addedSince.map((path) => [path, null])) };
      const next = Object.fromEntries(Object.entries(target).filter(([path, value]) => !same(value, saved[path])));
      setHistory((prev) => ({ edits: next, past: [...prev.past, prev.edits], lastPath: null }));
    } catch (err) {
      setError(`That version couldn't be loaded: ${reason(err)}`);
    }
  }

  // Publishes each changed record. If one fails, its edits stay so it can be retried.
  async function save(): Promise<string[]> {
    if (!saved || busy.current) return [];
    busy.current = true;
    setSaving(true);
    setError(null);
    const sent = edits;
    const current = { ...saved, ...sent };
    const done: string[] = [];
    const failed: string[] = [];

    await Promise.all(
      [...new Set(Object.keys(sent).map(recordOf))].map(async (record) => {
        const [kind, name] = record.split("/");
        const pick = (from: Values) =>
          Object.fromEntries(
            Object.entries(from)
              .filter(([path]) => path.startsWith(`${record}/`))
              .map(([path, value]) => [path.slice(record.length + 1), value])
          );
        try {
          if (kind === "design") await api.putDesign(designFrom(sent));
          else if (kind === "colors") await api.putThemeColors(name as Mode, pick(current) as Record<string, string>);
          else if (kind === "box") await api.putCardStyle(name as Mode, pick(current));
          else if (kind === "content") await api.putPageContent(name, pick(sent) as Record<string, string>);
          else if (name === "dashboard") await api.putDashboardLayout(current[record] as string[]);
          else await api.putPageLayout(name, current[record] as string[]);
          done.push(record);
        } catch (err) {
          failed.push(reason(err));
        }
      })
    );

    const savedNow = Object.entries(sent).filter(([path]) => done.includes(recordOf(path)));
    setSaved((prev) => ({ ...prev, ...Object.fromEntries(savedNow) }));
    setHistory((prev) => {
      const left = { ...prev.edits };
      // Anything changed again while saving stays unsaved.
      for (const [path, value] of savedNow) if (same(left[path], value)) delete left[path];
      return { edits: left, past: [], lastPath: null };
    });
    if (done.length && canDesign) {
      try {
        // Keep the starting point too, so the first publish can be undone.
        if (!versions.length) await api.addVersion(saved, "Before the first publish");
        await api.addVersion({ ...saved, ...Object.fromEntries(savedNow) });
        if (!failed.length) {
          await api.putDesignDraft(null);
          setDraftSaved(null);
        }
        setVersions(await api.getVersions());
      } catch (err) {
        failed.push(`The list of older versions wasn't updated (${reason(err)})`);
      }
    }
    if (failed.length) setError(`Not everything was published: ${failed.join(". ")}`);
    else setJustSaved(true);
    setSaving(false);
    busy.current = false;
    return done;
  }

  return { canDesign, versions, draftIsCurrent, saveDraft, restore, saved, edits, canUndo: history.past.length > 0, saving, justSaved, error, set, undo, discard, save };
}
