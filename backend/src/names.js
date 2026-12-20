import { createDecipheriv } from "node:crypto";
import { supabase } from "./db.js";
import { isAllowedRole } from "./session.js";

// Names are encrypted by the LumoraClear app (backend/config/secret.js there)
// with ENCRYPTION_KEY. This server only ever uses it for admin and developer
// names on Logs > Admin activity, and works without it (roles are shown instead).
function readKey() {
  const hex = process.env.ENCRYPTION_KEY?.trim() ?? "";
  if (!hex) return null;
  if (/^[0-9a-f]{64}$/i.test(hex)) return Buffer.from(hex, "hex");
  console.warn("[names] ENCRYPTION_KEY must be 64 hex characters, the same as the app's. Showing roles instead of names.");
  return null;
}
const KEY = readKey();
const CACHE_MS = 5 * 60_000;
const cache = new Map(); // user id -> { name, at }

function decrypt({ encrypted, iv, tag }) {
  const decipher = createDecipheriv("aes-256-gcm", KEY, Buffer.from(iv, "hex"));
  decipher.setAuthTag(Buffer.from(tag, "hex"));
  return decipher.update(encrypted, "hex", "utf8") + decipher.final("utf8");
}

// Full names by user id, for users with an admin role only: [{ id, role,
// first_name_id, last_name_id }] -> Map. Anyone it can't read is left out.
export async function adminNames(users) {
  const names = new Map();
  if (!KEY) return names;
  const now = Date.now();
  const missing = [];
  for (const user of users) {
    if (!isAllowedRole(user.role)) continue;
    const hit = cache.get(user.id);
    if (hit && now - hit.at < CACHE_MS) names.set(user.id, hit.name);
    else if (user.first_name_id && user.last_name_id) missing.push(user);
  }
  if (!missing.length) return names;

  const ids = missing.flatMap((user) => [user.first_name_id, user.last_name_id]);
  const { data, error } = await supabase.from("encryptedobject").select("id, encrypted, iv, tag").in("id", ids);
  if (error) {
    console.error("[names] failed to read admin names:", error.message);
    return names;
  }
  const parts = new Map(data.map((row) => [row.id, row]));
  for (const user of missing) {
    try {
      const name = [user.first_name_id, user.last_name_id].map((id) => decrypt(parts.get(id)).trim()).join(" ").trim();
      if (!name) continue;
      names.set(user.id, name);
      cache.set(user.id, { name, at: now });
    } catch {
      console.error(`[names] couldn't decrypt the name of user ${user.id}. Is ENCRYPTION_KEY the same as the app's?`);
    }
  }
  return names;
}
