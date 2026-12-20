import { Router } from "express";
import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { ipKeyGenerator, rateLimit } from "express-rate-limit";
import { logAudit } from "../audit.js";
import { supabase } from "../db.js";
import { endSession, getAdmin, isAllowedRole, startSession } from "../session.js";

export const authRouter = Router();

const LOCK_MS = 15 * 60 * 1000;
const MAX_FAILURES = 5; // the same as the main app's login
const MAX_FAILURES_PER_IP = 50; // higher: people behind one proxy share an address

// Says the same for a wrong password, an unknown email and an account that
// isn't an admin, so guessing doesn't reveal which accounts exist.
const REFUSED = "Wrong email or password, or this account can't use the admin site";
const LOCKED = "Too many attempts. Try again in 15 minutes.";

// Must match the main LumoraClear backend's hashForSearching() exactly —
// email_hash is the only way to look up a user, since email itself is
// stored encrypted.
const hashForSearching = (text) => crypto.createHash("sha256").update(text.toLowerCase().trim()).digest("hex");

// Compared against when there's no password to check, so that takes as long.
const noPassword = bcrypt.hash(crypto.randomBytes(16).toString("hex"), 12);

const limitFailures = (limit, keyGenerator) =>
  rateLimit({
    windowMs: LOCK_MS,
    limit,
    keyGenerator,
    skipSuccessfulRequests: true,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler: (req, res) => {
      // Once per lockout, so an attack can't flood the log.
      if (req.rateLimit.used === limit + 1) void logAudit(req, "ADMIN_LOGIN_BLOCKED", { success: false, notes: "Too many attempts" });
      res.status(429).json({ error: LOCKED });
    },
  });

function checkInput(req, res, next) {
  const { email, password } = req.body || {};
  if (typeof email !== "string" || !email.trim() || typeof password !== "string" || !password) {
    return res.status(400).json({ error: "Email and password are required" });
  }
  req.emailHash = hashForSearching(email);
  next();
}

const loginLimits = [limitFailures(MAX_FAILURES_PER_IP, (req) => ipKeyGenerator(req.ip)), checkInput, limitFailures(MAX_FAILURES, (req) => req.emailHash)];

authRouter.post("/login", loginLimits, async (req, res) => {
  const { data: user, error } = await supabase
    .from("users")
    .select("id, passwordHash, role, failed_login_attempts, account_locked_until")
    .eq("email_hash", req.emailHash)
    .maybeSingle();

  if (error) {
    console.error("[auth] login lookup failed:", error.message);
    return res.status(502).json({ error: "Couldn't log you in. Try again." });
  }

  const isAdmin = Boolean(user) && isAllowedRole(user.role);
  if (isAdmin && user.account_locked_until && new Date(user.account_locked_until) > new Date()) {
    await logAudit(req, "ADMIN_LOGIN_BLOCKED", { userId: user.id, targetType: "user", targetId: user.id, success: false, notes: "Account locked" });
    return res.status(429).json({ error: LOCKED });
  }

  // passwordHash is null for social-login-only accounts.
  const passwordOk = await bcrypt.compare(req.body.password, user?.passwordHash || (await noPassword));

  if (!isAdmin || !user.passwordHash || !passwordOk) {
    // The lock is shared with the main app's login. Only admins are counted:
    // nothing can be learned about other accounts here.
    if (isAdmin) {
      const failures = (user.failed_login_attempts ?? 0) + 1;
      const lock = failures >= MAX_FAILURES ? { account_locked_until: new Date(Date.now() + LOCK_MS).toISOString() } : {};
      const { error: lockError } = await supabase.from("users").update({ failed_login_attempts: failures, ...lock }).eq("id", user.id);
      if (lockError) console.error("[auth] failed to count a wrong password:", lockError.message);
    }
    await logAudit(req, "ADMIN_LOGIN_FAILED", { userId: user?.id ?? null, targetType: "user", targetId: user?.id ?? null, success: false });
    return res.status(401).json({ error: REFUSED });
  }

  const { error: resetError } = await supabase
    .from("users")
    .update({ failed_login_attempts: 0, account_locked_until: null, last_login: new Date().toISOString() })
    .eq("id", user.id);
  if (resetError) console.error("[auth] failed to reset the login counter:", resetError.message);

  startSession(req, user);
  await logAudit(req, "ADMIN_LOGIN", { userId: user.id, targetType: "admin_session", targetId: req.session.sid });
  res.json({ ok: true, role: user.role });
});

authRouter.post("/logout", async (req, res) => {
  await endSession(req);
  res.json({ ok: true });
});

authRouter.get("/me", async (req, res) => {
  try {
    const admin = await getAdmin(req);
    res.json(admin ? { authenticated: true, role: admin.role } : { authenticated: false });
  } catch (err) {
    console.error("[auth] failed to check the session:", err.message);
    res.status(502).json({ error: "Couldn't check your login. Try again." });
  }
});
