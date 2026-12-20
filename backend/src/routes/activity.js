import { Router } from "express";
import { logAudit } from "../audit.js";

export const activityRouter = Router();

// The pages of this site and their tabs, as they appear in the address. The
// first tab is the one a page opens on.
const PAGES = {
  logs: { label: "Logs", tabs: { all: "All activity", admin: "Admin activity" } },
  health: { label: "Health", tabs: { endpoints: "Endpoints", calls: "Call log" } },
  edit: { label: "Edit" },
  updates: { label: "Updates" },
  website: { label: "Website", tabs: { updates: "Updates", compliance: "Compliance" } },
  database: { label: "Database" },
};
const REPEAT_MS = 10_000; // the same page again this soon, such as a reload, isn't saved twice
const lastVisit = new Map(); // session id -> { place, at }

// Records which page an admin opened, such as "Health – Call log".
activityRouter.post("/visit", async (req, res) => {
  const { page, tab } = req.body ?? {};
  const known = typeof page === "string" && Object.hasOwn(PAGES, page) ? PAGES[page] : null;
  if (!known || (tab != null && !(typeof tab === "string" && known.tabs && Object.hasOwn(known.tabs, tab)))) return res.status(400).json({ error: "Unknown page" });
  const tabLabel = known.tabs ? known.tabs[tab ?? Object.keys(known.tabs)[0]] : null;
  const place = tabLabel ? `${known.label} – ${tabLabel}` : known.label;

  const sid = req.session.sid;
  const now = Date.now();
  const last = lastVisit.get(sid);
  if (last?.place === place && now - last.at < REPEAT_MS) return res.status(204).end();
  lastVisit.set(sid, { place, at: now });
  for (const [id, visit] of lastVisit) if (now - visit.at > REPEAT_MS) lastVisit.delete(id);

  await logAudit(req, "ADMIN_PAGE_VIEWED", { targetType: "admin_page", targetId: sid, notes: place });
  res.status(204).end();
});
