import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { logAudit } from "./audit.js";
import { supabase } from "./db.js";

export const SESSION_MAX_AGE_MS = 12 * 60 * 60 * 1000;
// Roles allowed into the admin site.
const ALLOWED_ROLES = ["Admin", "Developer"];
const MIN_SECRET_LENGTH = 32;
const RECHECK_MS = 30_000; // how soon a removed role or changed password takes effect

// Anyone who guesses the secret can sign in as an admin, so production won't
// start with a weak one.
function readSecret() {
  const secret = process.env.SESSION_SECRET?.trim() ?? "";
  if (secret.length >= MIN_SECRET_LENGTH) return secret;
  const problem = `SESSION_SECRET must be at least ${MIN_SECRET_LENGTH} random characters. See backend/.env.example.`;
  if (process.env.NODE_ENV === "production") throw new Error(problem);
  console.warn(`[session] ${problem} Using a temporary one, so restarting logs you out.`);
  return randomBytes(32).toString("hex");
}
export const SESSION_SECRET = readSecret();

export const isAllowedRole = (role) => ALLOWED_ROLES.includes(role);

// Changes when the password does, which ends sessions started with the old one.
const passwordMark = (passwordHash) => createHmac("sha256", SESSION_SECRET).update(String(passwordHash)).digest("hex").slice(0, 32);

const checked = new Map(); // session id -> { at, admin }
const ended = new Map(); // session id -> when it was logged out

function forgetOld(map, maxAge, timeOf) {
  if (map.size > 500) for (const [key, value] of map) if (Date.now() - timeOf(value) > maxAge) map.delete(key);
}

export function startSession(req, user) {
  req.session = { sid: randomUUID(), userId: user.id, startedAt: Date.now(), mark: passwordMark(user.passwordHash) };
}

// The cookie alone can't be taken back, so a logout is also recorded. The
// audit entry keeps it ended after this server restarts.
export async function endSession(req) {
  const admin = await getAdmin(req).catch(() => null);
  const { sid } = req.session ?? {};
  if (admin) {
    forgetOld(ended, SESSION_MAX_AGE_MS, (at) => at);
    ended.set(sid, Date.now());
    checked.delete(sid);
    await logAudit(req, "ADMIN_LOGOUT", { userId: admin.id, targetType: "admin_session", targetId: sid });
  }
  req.session = null;
}

// The signed-in admin, or null. Throws if the database can't be asked.
export async function getAdmin(req) {
  const { sid, userId, startedAt, mark } = req.session ?? {};
  if (!sid || !userId || ended.has(sid)) return null;
  // The browser drops the cookie after 12 hours, but a copied one wouldn't be.
  const age = Date.now() - startedAt;
  if (!(age >= 0 && age < SESSION_MAX_AGE_MS)) return null;

  const hit = checked.get(sid);
  if (hit && Date.now() - hit.at < RECHECK_MS) return hit.admin;

  const [user, logout] = await Promise.all([
    supabase.from("users").select("id, role, passwordHash").eq("id", userId).maybeSingle(),
    supabase.from("audit_logs").select("id").eq("action", "ADMIN_LOGOUT").eq("target_id", sid).limit(1),
  ]);
  const error = user.error ?? logout.error;
  if (error) throw new Error(error.message);

  const valid = user.data && isAllowedRole(user.data.role) && passwordMark(user.data.passwordHash) === mark && logout.data.length === 0;
  const admin = valid && !ended.has(sid) ? { id: user.data.id, role: user.data.role } : null;
  forgetOld(checked, RECHECK_MS, (entry) => entry.at);
  checked.set(sid, { at: Date.now(), admin });
  return admin;
}
