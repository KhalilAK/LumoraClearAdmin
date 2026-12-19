import { createHash, randomUUID } from "node:crypto";
import { Router } from "express";
import { supabase } from "../db.js";

export const designRouter = Router();

// Edits to single texts, boxes, buttons, icons and images in the app. The
// "live" row is what the app shows: { items: { key: edit }, texts: { original:
// new } }. See app/Context/Editable.tsx in the main LumoraClear repo, whose
// server creates these tables.

const KEY_RE = /^[a-z0-9]{7}(\.[a-z0-9]{7}){0,7}$/;
const COLOR_RE = /^(#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})|rgba?\([\d\s.,%]{5,40}\))$/i;
const MAX_TEXT = 2000;
const MAX_ENTRIES = 5000;
const KEEP_VERSIONS = 50;
const ICON_RE = /^[a-z0-9-]{1,40}$/;
const IMAGE_RE = /^[0-9a-f]{32}$/;
const MAX_IMAGE_BYTES = 1_000_000;

const sides = (name, min, max) => Object.fromEntries(["Top", "Right", "Bottom", "Left"].map((side) => [name + side, [min, max]]));
const NUMBERS = { fontSize: [8, 72], borderRadius: [0, 200], borderWidth: [0, 20], opacity: [0.1, 1], width: [8, 600], height: [8, 600], ...sides("padding", 0, 200), ...sides("margin", -100, 200) };
const CHOICES = { fontWeight: ["400", "500", "600", "700", "800"], textAlign: ["left", "center", "right"] };
const COLORS = ["color", "backgroundColor", "borderColor"];

const isObject = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
const every = (value, check) => isObject(value) && Object.entries(value).every(([key, v]) => check(key, v));
const isText = (value) => typeof value === "string" && value.length <= MAX_TEXT;
const isColors = (value) => every(value, (key, v) => COLORS.includes(key) && typeof v === "string" && COLOR_RE.test(v));
const isStyle = (value) =>
  every(value, (key, v) => {
    if (Object.hasOwn(NUMBERS, key)) return typeof v === "number" && v >= NUMBERS[key][0] && v <= NUMBERS[key][1];
    return Object.hasOwn(CHOICES, key) && CHOICES[key].includes(v);
  });

const PARTS = {
  text: (value) => every(value, (original, v) => isText(original) && isText(v)),
  style: isStyle,
  light: isColors,
  dark: isColors,
  hidden: (value) => typeof value === "boolean",
  // { <original icon, or "image">: { icon: name } or { image: id } }
  swap: (value) => every(value, (from, v) => ICON_RE.test(from) && isSwap(v)),
};
const isSwap = (value) =>
  isObject(value) &&
  Object.keys(value).length === 1 &&
  ((typeof value.icon === "string" && ICON_RE.test(value.icon)) || (typeof value.image === "string" && IMAGE_RE.test(value.image)));
const isItem = (value) => every(value, (part, v) => Object.hasOwn(PARTS, part) && PARTS[part](v));

// Sets each changed entry; null takes it out.
function merge(current, changes) {
  const next = { ...current };
  for (const [key, value] of Object.entries(changes)) {
    if (value === null) delete next[key];
    else next[key] = value;
  }
  return next;
}

// The app's server creates the tables the first time it runs with this feature.
const isMissingTable = (error) => error.code === "PGRST205" || error.code === "42P01";

function fail(res, what, error) {
  console.error(`[design] failed to ${what}:`, error.message);
  if (isMissingTable(error)) return res.status(409).json({ error: "Update the app's server first, then try again" });
  return res.status(502).json({ error: "Database query failed", detail: error.message });
}

const saveRow = (key, content) =>
  supabase.from("app_design").upsert({ key, content, updated_at: new Date().toISOString() }, { onConflict: "key" });

designRouter.get("/", async (req, res) => {
  const { data, error } = await supabase.from("app_design").select("key, content");
  if (error && isMissingTable(error)) return res.json({ available: false, items: {}, texts: {}, draft: null });
  if (error) return fail(res, "load the design", error);
  const row = (key) => data.find((r) => r.key === key)?.content;
  res.json({ available: true, items: row("live")?.items ?? {}, texts: row("live")?.texts ?? {}, draft: row("draft")?.edits ?? null });
});

// Only what changed, so two people publishing different things don't undo each other.
designRouter.put("/", async (req, res) => {
  const { items = {}, texts = {} } = req.body || {};
  if (!every(items, (key, value) => KEY_RE.test(key) && (value === null || isItem(value)))) {
    return res.status(400).json({ error: "One of the changes has a color, size or text that isn't valid" });
  }
  if (!every(texts, (original, value) => isText(original) && (value === null || isText(value)))) {
    return res.status(400).json({ error: `Text can be up to ${MAX_TEXT} characters` });
  }

  const { data, error } = await supabase.from("app_design").select("content").eq("key", "live").maybeSingle();
  if (error) return fail(res, "load the design", error);
  const next = { items: merge(data?.content.items, items), texts: merge(data?.content.texts, texts) };
  if (Object.keys(next.items).length + Object.keys(next.texts).length > MAX_ENTRIES) {
    return res.status(400).json({ error: "There are too many edits to save" });
  }
  const { error: saveError } = await saveRow("live", next);
  if (saveError) return fail(res, "publish the design", saveError);
  res.json(next);
});

// Work that isn't published yet. `edits` is null once there's none.
designRouter.put("/draft", async (req, res) => {
  const { edits } = req.body || {};
  if (edits !== null && !isObject(edits)) return res.status(400).json({ error: "edits must be an object or null" });
  const { error } = await saveRow("draft", { edits });
  if (error) return fail(res, "save the draft", error);
  res.json({ ok: true });
});

// What a file really is, from its first bytes.
function imageType(bytes) {
  if (bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a") return "image/png";
  if (bytes.subarray(0, 3).toString("hex") === "ffd8ff") return "image/jpeg";
  if (bytes.subarray(0, 4).toString("latin1") === "RIFF" && bytes.subarray(8, 12).toString("latin1") === "WEBP") return "image/webp";
  return null;
}

// Uploaded pictures. The app loads them from its own server (/app-image/:id),
// so anyone can see one who knows its ID, even before it's published.
designRouter.post("/images", async (req, res) => {
  const { data, width, height } = req.body || {};
  const isSide = (n) => Number.isInteger(n) && n > 0 && n <= 4096;
  const bytes = typeof data === "string" && /^[A-Za-z0-9+/]+={0,2}$/.test(data) ? Buffer.from(data, "base64") : null;
  const mime = bytes && imageType(bytes);
  if (!mime || !isSide(width) || !isSide(height)) return res.status(400).json({ error: "Use a PNG, JPEG, WebP or SVG picture" });
  if (bytes.length > MAX_IMAGE_BYTES) return res.status(400).json({ error: "That picture is too big" });

  const id = createHash("sha256").update(bytes).digest("hex").slice(0, 32);
  // Uploading the same picture again moves it to the front of the list.
  const row = { id, mime, data: bytes.toString("base64"), width, height, created_at: new Date().toISOString() };
  const { error } = await supabase.from("app_image").upsert(row, { onConflict: "id" });
  if (error) return fail(res, "save the picture", error);
  res.status(201).json({ id, width, height });
});

designRouter.get("/images", async (req, res) => {
  const { data, error } = await supabase.from("app_image").select("id, width, height").order("created_at", { ascending: false }).limit(60);
  if (error && isMissingTable(error)) return res.json([]);
  if (error) return fail(res, "load the pictures", error);
  res.json(data);
});

designRouter.get("/images/:id", async (req, res) => {
  if (!IMAGE_RE.test(req.params.id)) return res.status(404).json({ error: "Picture not found" });
  const { data, error } = await supabase.from("app_image").select("data").eq("id", req.params.id).maybeSingle();
  if (error) return fail(res, "load the picture", error);
  const bytes = data && Buffer.from(data.data, "base64");
  const mime = bytes && imageType(bytes);
  if (!mime) return res.status(404).json({ error: "Picture not found" });
  res.set({ "Content-Type": mime, "Cache-Control": "private, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff" });
  res.send(bytes);
});

designRouter.get("/history", async (req, res) => {
  const { data, error } = await supabase
    .from("app_design_history")
    .select("id, note, created_at")
    .order("created_at", { ascending: false })
    .limit(KEEP_VERSIONS);
  if (error && isMissingTable(error)) return res.json([]);
  if (error) return fail(res, "load the versions", error);
  res.json(data);
});

designRouter.get("/history/:id", async (req, res) => {
  if (!/^[0-9a-f-]{36}$/i.test(req.params.id)) return res.status(404).json({ error: "Version not found" });
  const { data, error } = await supabase.from("app_design_history").select("content").eq("id", req.params.id).maybeSingle();
  if (error) return fail(res, "load the version", error);
  if (!data) return res.status(404).json({ error: "Version not found" });
  res.json(data.content);
});

designRouter.post("/history", async (req, res) => {
  const { values, note } = req.body || {};
  if (!isObject(values)) return res.status(400).json({ error: "values must be an object" });
  const { error } = await supabase.from("app_design_history").insert({
    id: randomUUID(),
    content: values,
    note: typeof note === "string" ? note.slice(0, 200) : null,
    published_by: req.session.userId ?? null,
    created_at: new Date().toISOString(),
  });
  if (error) return fail(res, "save the version", error);

  const { data: old } = await supabase
    .from("app_design_history")
    .select("id")
    .order("created_at", { ascending: false })
    .range(KEEP_VERSIONS, KEEP_VERSIONS + 49);
  if (old?.length) await supabase.from("app_design_history").delete().in("id", old.map((row) => row.id));
  res.json({ ok: true });
});
