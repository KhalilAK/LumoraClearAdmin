import { Router } from "express";
import { logAudit } from "../audit.js";
import { supabase } from "../db.js";
import { matchesWhen } from "../when.js";
import { buildSearchFilter, matchesText, readQuery, readWhen, searchByTime } from "../search.js";
import { TABLES, getRowOrder, getTableByKey, visibleColumns } from "../schema/tables.js";

export const tablesRouter = Router();

const MAX_LIMIT = 200;
const DEFAULT_LIMIT = 50;
const IN_MEMORY_LIMIT = 1000;

// List of all browsable tables + their column metadata. No row data here.
tablesRouter.get("/", (req, res) => {
  res.json(
    TABLES.map((table) => ({
      key: table.key,
      group: table.group,
      tableName: table.tableName,
      displayName: table.displayName,
      primaryKey: table.primaryKey,
      description: table.description || null,
      columns: visibleColumns(table),
    }))
  );
});

// Read-only paginated rows for one table. `key` is resolved against the
// static TABLES whitelist below — never pass req.params.key straight to
// supabase.from(), even though the client parameterizes it safely either way.
tablesRouter.get("/:key/rows", async (req, res) => {
  const table = getTableByKey(req.params.key);
  if (!table) {
    return res.status(404).json({ error: `Unknown table "${req.params.key}"` });
  }

  const limit = Math.min(MAX_LIMIT, Math.max(1, parseInt(req.query.limit, 10) || DEFAULT_LIMIT));
  const offset = Math.max(0, parseInt(req.query.offset, 10) || 0);

  const q = readQuery(req.query.q);
  const when = readWhen(req.query);
  const start = (columns, options) => supabase.from(table.tableName).select(columns, options);
  const order = (query) => getRowOrder(table).reduce((sorted, { column, ascending = true }) => sorted.order(column, { ascending, nullsFirst: false }), query);
  const columns = visibleColumns(table).map((c) => c.name).join(",");

  // A time with no date is looked up by the column the list is sorted by.
  const isTime = when !== null && !when.dates;
  const newestBy = getRowOrder(table)[0].column;
  const byTime = isTime && table.columns.some((c) => c.name === newestBy && c.type === "timestamp");
  // JSON and array columns can't be text-searched through this API, and tables
  // not sorted by time can't be searched by it. Those are tiny, so they're
  // filtered here instead.
  const inMemory = q !== "" && !byTime && (isTime || table.columns.some((c) => c.type === "jsonb" || c.type.endsWith("[]")));
  const filter = q !== "" && !inMemory && !byTime ? buildSearchFilter(table.columns, q, when) : null;
  if (q !== "" && !inMemory && !byTime && !filter) return res.json({ rows: [], total: 0, limit, offset });

  let result;
  if (byTime) {
    result = await searchByTime({ start, columns, column: newestBy, when, order, limit, offset });
  } else {
    const query = order(filter ? start(columns, { count: "exact" }).or(filter) : start(columns, { count: "exact" }));
    result = await (inMemory ? query.limit(IN_MEMORY_LIMIT) : query.range(offset, offset + limit - 1));
  }
  const { data, error, count } = result;

  if (error) {
    console.error(`[tables] failed to read "${table.tableName}":`, error.message);
    return res.status(502).json({ error: "Database query failed" });
  }

  // HIPAA asks for a record of who looked at what. The app's own appearance
  // settings aren't personal, so those are left out.
  if (table.group !== "App appearance") {
    void logAudit(req, "ADMIN_RECORDS_VIEWED", { targetType: table.tableName, notes: `${data.length} records from ${offset + 1}${q ? ", from a search" : ""}` });
  }

  if (inMemory) {
    const matches = data.filter((row) => matchesText(JSON.stringify(Object.values(row)), q) || (when && Object.values(row).some((value) => matchesWhen(value, when))));
    return res.json({ rows: matches.slice(offset, offset + limit), total: matches.length, limit, offset });
  }

  res.json({ rows: data, total: count, limit, offset });
});
