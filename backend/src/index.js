import "dotenv/config";
import express from "express";
import cors from "cors";
import cookieSession from "cookie-session";
import helmet from "helmet";

import { authRouter } from "./routes/auth.js";
import { tablesRouter } from "./routes/tables.js";
import { themeRouter } from "./routes/theme.js";
import { logsRouter } from "./routes/logs.js";
import { monitorRouter } from "./routes/monitor.js";
import { dashboardLayoutRouter } from "./routes/dashboardLayout.js";
import { pageLayoutRouter } from "./routes/pageLayout.js";
import { pageContentRouter } from "./routes/pageContent.js";
import { cardStyleRouter } from "./routes/cardStyle.js";
import { designRouter } from "./routes/design.js";
import { websiteRouter } from "./routes/website.js";
import { activityRouter } from "./routes/activity.js";
import { requireAuth } from "./middleware/requireAuth.js";
import { auditChanges } from "./audit.js";
import { SESSION_MAX_AGE_MS, SESSION_SECRET } from "./session.js";

const isProduction = process.env.NODE_ENV === "production";

const app = express();
app.set("trust proxy", 1); // Render sits behind a proxy — needed for secure cookies to work

// Nothing this server sends should run as a page, including uploaded SVGs.
app.use(
  helmet({
    contentSecurityPolicy: { useDefaults: false, directives: { defaultSrc: ["'none'"], styleSrc: ["'unsafe-inline'"], frameAncestors: ["'none'"], sandbox: [] } },
    xFrameOptions: { action: "deny" },
  })
);
app.use((req, res, next) => {
  res.set("Cache-Control", "no-store"); // answers can hold patient data
  next();
});

const allowedOrigins = [
  ...(isProduction ? [] : ["http://localhost:5173", "http://localhost:5174"]),
  "https://lumora-clear-admin.vercel.app",
  ...(process.env.FRONTEND_ORIGIN ?? "").split(",").map((origin) => origin.trim()).filter((origin) => origin && !(isProduction && origin.includes("//localhost"))),
];

app.use(
  cors({
    origin: function (origin, callback) {
      // Allow requests with no origin (like mobile apps, Postman, or curl)
      if (!origin) return callback(null, true);

      if (allowedOrigins.indexOf(origin) === -1) {
        return callback(Object.assign(new Error("Requests from this address aren't allowed"), { status: 403, expose: true }), false);
      }
      return callback(null, true);
    },
    credentials: true,
  })
);
app.use(
  cookieSession({
    name: "lumora_admin_session",
    secret: SESSION_SECRET,
    maxAge: SESSION_MAX_AGE_MS,
    // The browser only ever talks to the frontend's own address, which passes
    // /api on to this server (see frontend/vercel.json), so other sites never
    // need to send this cookie.
    sameSite: "lax",
    httpOnly: true,
    secure: isProduction,
  })
);

app.get("/api/health", (req, res) => res.json({ ok: true }));

app.use("/api/auth", express.json({ limit: "10kb" }), authRouter);

// Everything below needs a login, which is checked before reading the body.
app.use("/api", requireAuth, auditChanges, express.json({ limit: "2mb" })); // a saved version of the whole design can be large
app.use("/api/tables", tablesRouter);
app.use("/api/theme", themeRouter);
app.use("/api/logs", logsRouter);
app.use("/api/monitor", monitorRouter);
app.use("/api/dashboard-layout", dashboardLayoutRouter);
app.use("/api/page-layout", pageLayoutRouter);
app.use("/api/page-content", pageContentRouter);
app.use("/api/card-style", cardStyleRouter);
app.use("/api/design", designRouter);
app.use("/api/website", websiteRouter);
app.use("/api/activity", activityRouter);

app.use((req, res) => res.status(404).json({ error: "Not found" }));

// Anything unexpected, including a body that isn't valid JSON. Details go to
// the server's log only.
app.use((err, req, res, next) => {
  const status = err.status >= 400 && err.status < 500 ? err.status : 500;
  if (status === 500) console.error("[server] request failed:", err);
  if (res.headersSent) return next(err);
  const message = status === 500 ? "Something went wrong" : status === 413 ? "That's too large" : status === 403 ? err.message : "The request wasn't valid";
  res.status(status).json({ error: message });
});

const port = process.env.PORT || 4000;
app.listen(port, () => {
  console.log(`LumoraClear admin backend listening on http://localhost:${port}`);
});
