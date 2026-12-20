import { randomUUID } from "node:crypto";
import { supabase } from "./db.js";

// Vercel puts the visitor's address first. It can be faked by calling this
// server directly, so it's only for the record, never for deciding anything.
const visitorIp = (req) => String(req.get("x-forwarded-for")?.split(",")[0].trim() || req.ip || "").slice(0, 50) || null;

// Adds to the same audit_logs table the main app uses. Never put search text,
// emails or record contents in `notes`. Resolves to false if it wasn't saved.
export async function logAudit(req, action, { userId = req.admin?.id ?? null, targetType = null, targetId = null, success = true, notes = null } = {}) {
  const { error } = await supabase.from("audit_logs").insert({
    id: randomUUID(),
    timestamp: new Date().toISOString(),
    user_id: userId,
    action,
    target_type: targetType,
    target_id: targetId,
    ip_address: visitorIp(req),
    user_agent: req.get("user-agent")?.slice(0, 500) ?? null,
    success,
    notes,
  });
  if (error) console.error(`[audit] failed to save ${action}:`, error.message);
  return !error;
}

// Records every request that changes something, once its result is known.
// Page visits are recorded on their own (routes/activity.js).
export function auditChanges(req, res, next) {
  if (!["GET", "HEAD", "OPTIONS"].includes(req.method) && !req.originalUrl.startsWith("/api/activity/")) {
    const path = req.originalUrl.split("?")[0].slice(0, 200);
    res.on("finish", () => void logAudit(req, "ADMIN_CHANGED", { targetType: "admin_site", success: res.statusCode < 400, notes: `${req.method} ${path}` }));
  }
  next();
}
