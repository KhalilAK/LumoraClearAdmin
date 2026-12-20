import crypto from "node:crypto";
import { dailyRanges, parseWhen, rangesFor, readTimeZone } from "./when.js";

const MAX_QUERY_LENGTH = 100;
const INT32_MAX = 2147483647;

// ?q= as trimmed text, or "" when absent.
export function readQuery(value) {
  return typeof value === "string" ? value.trim().slice(0, MAX_QUERY_LENGTH) : "";
}

// ?q= and ?tz= read as a date or time, or null if it's something else.
export const readWhen = (query) => parseWhen(readQuery(query.q), readTimeZone(query.tz));

const inRanges = (column, ranges) =>
  ranges.map(([from, to]) => `and(${column}.gte.${new Date(from).toISOString()},${column}.lt.${new Date(to).toISOString()})`);

// Quotes a value for PostgREST's or=(...) syntax, so commas, dots and brackets
// typed by the user stay part of the value.
const quote = (value) => `"${String(value).replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;

// Words in order with anything between them, so "login failed" finds
// LOGIN_FAILED. LIKE's own wildcards are escaped.
const likePattern = (q) => `%${q.split(/\s+/).map((word) => word.replace(/[\\%_]/g, "\\$&")).join("%")}%`;

// The admin shows only the first 8 characters of a UUID, so match by prefix:
// every UUID starting with it falls between prefix+000… and prefix+fff….
function uuidRange(q) {
  const hex = q.replace(/-/g, "").toLowerCase();
  if (!/^[0-9a-f]{6,32}$/.test(hex)) return null;
  const toUuid = (digits) => digits.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
  return [toUuid(hex.padEnd(32, "0")), toUuid(hex.padEnd(32, "f"))];
}

// Builds a PostgREST or=(...) filter matching `q` against every column that
// could hold it, or null if none could. `columns` is the static metadata from
// schema/tables.js, so column names never come from the client. Secret columns
// are skipped, or searching could be used to guess them piece by piece.
export function buildSearchFilter(columns, q, when = null) {
  const pattern = quote(likePattern(q));
  const uuids = uuidRange(q);
  const amount = q.replace(/[$,]/g, "");
  const number = /^-?\d+(\.\d+)?$/.test(amount) && amount.length <= 15 ? Number(amount) : null;
  const conditions = [];

  for (const { name, type, secret } of columns) {
    if (secret) continue;
    if (type === "string" || type === "text") {
      conditions.push(`${name}.ilike.${pattern}`);
      // Emails are stored encrypted, so a full address can only match its hash
      // (the same one login uses; see routes/auth.js).
      if (name === "email_hash" && q.includes("@")) {
        conditions.push(`${name}.eq.${crypto.createHash("sha256").update(q.toLowerCase()).digest("hex")}`);
      }
    } else if (type === "uuid" && uuids) {
      conditions.push(`and(${name}.gte.${uuids[0]},${name}.lte.${uuids[1]})`);
    } else if (number !== null && (type === "numeric" || type === "double")) {
      conditions.push(`${name}.eq.${number}`);
    } else if (
      number !== null &&
      Number.isInteger(number) &&
      (type === "bigint" || (type === "integer" && Math.abs(number) <= INT32_MAX))
    ) {
      conditions.push(`${name}.eq.${number}`);
    } else if (when?.dates && !when.time && type === "date") {
      for (const { year, month, day } of when.dates) conditions.push(`${name}.eq.${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`);
    } else if (when?.dates && type === "timestamp") {
      conditions.push(...inRanges(name, rangesFor(when)));
    }
  }

  return conditions.length > 0 ? conditions.join(",") : null;
}

// Finds records made at a time of day, on any date. The database can't compare
// only the time, so this asks for that minute on every day there is, a group of
// days per request. `column` must be what the list is sorted by, newest first.
// `start(columns, options)` begins a query with any other filters applied.
export async function searchByTime({ start, columns, column, when, order, limit, offset }) {
  const first = await start(column).order(column, { ascending: true }).limit(1);
  if (first.error) return first;
  if (first.data.length === 0) return { data: [], count: 0, error: null };

  const filters = dailyRanges(when, Date.parse(first.data[0][column])).map((ranges) => inRanges(column, ranges).join(","));
  const counts = await Promise.all(filters.map((filter) => start(column, { count: "exact", head: true }).or(filter)));
  const failed = counts.find((result) => result.error);
  if (failed) return failed;

  // Take the wanted rows from whichever groups hold them.
  const pieces = [];
  let skip = offset;
  let want = limit;
  counts.forEach(({ count }, i) => {
    const take = Math.min(want, Math.max(0, count - skip));
    if (take > 0) pieces.push({ filter: filters[i], from: skip, to: skip + take - 1 });
    skip = Math.max(0, skip - count);
    want -= take;
  });
  const rows = await Promise.all(pieces.map(({ filter, from, to }) => order(start(columns).or(filter)).range(from, to)));
  return rows.find((result) => result.error) ?? { data: rows.flatMap((result) => result.data), count: counts.reduce((sum, { count }) => sum + count, 0), error: null };
}

// Same word matching as likePattern, for data already in memory.
export function matchesText(text, q) {
  const haystack = text.toLowerCase();
  let from = 0;
  for (const word of q.toLowerCase().split(/\s+/)) {
    const at = haystack.indexOf(word, from);
    if (at === -1) return false;
    from = at + word.length;
  }
  return true;
}
