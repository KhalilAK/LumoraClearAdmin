import { Router } from "express";
import { supabase } from "../db.js";
import { getTableByKey } from "../schema/tables.js";
import { buildSearchFilter, readQuery, readWhen, searchByTime } from "../search.js";

// Read-only API health: hourly totals from request_stats, individual requests
// from request_logs. Both are written by the main LumoraClear backend.
export const monitorRouter = Router();

const RANGE_HOURS = { "24h": 24, "7d": 24 * 7, "30d": 24 * 30 };
const BATCH = 1000; // Supabase returns at most this many rows per query
const MAX_LIMIT = 100;
const DEFAULT_LIMIT = 25;

// One entry per method + endpoint, with its response codes added up.
monitorRouter.get("/endpoints", async (req, res) => {
  const hours = Object.hasOwn(RANGE_HOURS, req.query.range) ? RANGE_HOURS[req.query.range] : RANGE_HOURS["24h"];
  const since = new Date(Date.now() - hours * 60 * 60 * 1000);
  since.setUTCMinutes(0, 0, 0); // rows are stamped with the start of their hour

  const endpoints = new Map();
  for (let from = 0; ; from += BATCH) {
    const { data, error } = await supabase
      .from("request_stats")
      .select("method, endpoint, status, requests, failures, total_ms, max_ms")
      .gte("hour", since.toISOString())
      .order("hour")
      .order("method")
      .order("endpoint")
      .order("status")
      .range(from, from + BATCH - 1);

    if (error) {
      console.error("[monitor] failed to read request_stats:", error.message);
      return res.status(502).json({ error: "Database query failed" });
    }

    for (const row of data) {
      const key = `${row.method} ${row.endpoint}`;
      const entry = endpoints.get(key) ?? {
        method: row.method,
        endpoint: row.endpoint,
        requests: 0,
        failures: 0,
        serverErrors: 0,
        totalMs: 0,
        maxMs: 0,
        statuses: {},
      };
      entry.requests += row.requests;
      entry.failures += row.failures;
      if (row.status >= 500) entry.serverErrors += row.requests;
      entry.totalMs += Number(row.total_ms);
      entry.maxMs = Math.max(entry.maxMs, row.max_ms);
      entry.statuses[row.status] = (entry.statuses[row.status] ?? 0) + row.requests;
      endpoints.set(key, entry);
    }
    if (data.length < BATCH) break;
  }

  // Problems first, then busiest.
  res.json(
    [...endpoints.values()].sort((a, b) => b.serverErrors - a.serverErrors || b.failures - a.failures || b.requests - a.requests)
  );
});

// Newest first. Optional filters: method, endpoint, failed=true, and q to search.
monitorRouter.get("/requests", async (req, res) => {
  const limit = Math.min(MAX_LIMIT, Math.max(1, parseInt(req.query.limit, 10) || DEFAULT_LIMIT));
  const offset = Math.max(0, parseInt(req.query.offset, 10) || 0);
  const { method, endpoint, failed } = req.query;

  const start = (columns, options) => {
    let query = supabase.from("request_logs").select(columns, options);
    if (typeof method === "string" && method) query = query.eq("method", method);
    if (typeof endpoint === "string" && endpoint) query = query.eq("endpoint", endpoint);
    return failed === "true" ? query.eq("failed", true) : query;
  };
  const columns = "id, created_at, method, endpoint, status, failed, duration_ms, user_message, error_type, error_code, error_message, error_location";
  const order = (query) => query.order("created_at", { ascending: false }).order("id");

  const q = readQuery(req.query.q);
  const when = readWhen(req.query);
  let result;
  if (when && !when.dates) {
    result = await searchByTime({ start, columns, column: "created_at", when, order, limit, offset });
  } else {
    let query = start(columns, { count: "exact" });
    // Never null for this table: it has text columns, which match any search.
    if (q) query = query.or(buildSearchFilter(getTableByKey("request_logs").columns, q, when));
    result = await order(query).range(offset, offset + limit - 1);
  }
  const { data, error, count } = result;

  if (error) {
    console.error("[monitor] failed to read request_logs:", error.message);
    return res.status(502).json({ error: "Database query failed" });
  }

  res.json({ rows: data, total: count, limit, offset });
});
