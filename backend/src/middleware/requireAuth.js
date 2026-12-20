import { getAdmin } from "../session.js";

// Sets req.admin to { id, role }.
export async function requireAuth(req, res, next) {
  try {
    req.admin = await getAdmin(req);
  } catch (err) {
    console.error("[auth] failed to check the session:", err.message);
    return res.status(502).json({ error: "Couldn't check your login. Try again." });
  }
  if (!req.admin) return res.status(401).json({ error: "Not authenticated" });
  next();
}
