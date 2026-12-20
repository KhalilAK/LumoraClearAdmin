import crypto from "node:crypto";

const MAX_QUERY_LENGTH = 100;
const INT32_MAX = 2147483647;

// ?q= as trimmed text, or "" when absent.
export function readQuery(value) {
  return typeof value === "string" ? value.trim().slice(0, MAX_QUERY_LENGTH) : "";
}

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

// "2026-12-18" or "Dec 18, 2026" -> that day and the next, as YYYY-MM-DD (UTC).
function dayRange(q) {
  let iso = /^\d{4}-\d{2}-\d{2}$/.test(q) ? q : null;
  if (!iso && /^[a-z]{3,9}\.? \d{1,2},? \d{4}$/i.test(q)) {
    const parsed = new Date(`${q} UTC`);
    if (!Number.isNaN(parsed.getTime())) iso = parsed.toISOString().slice(0, 10);
  }
  if (!iso) return null;
  const start = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(start.getTime()) || start.toISOString().slice(0, 10) !== iso) return null;
  return [iso, new Date(start.getTime() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10)];
}

// Builds a PostgREST or=(...) filter matching `q` against every column that
// could hold it, or null if none could. `columns` is the static metadata from
// schema/tables.js, so column names never come from the client. Secret columns
// are skipped, or searching could be used to guess them piece by piece.
export function buildSearchFilter(columns, q) {
  const pattern = quote(likePattern(q));
  const uuids = uuidRange(q);
  const days = dayRange(q);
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
    } else if (days && type === "date") {
      conditions.push(`${name}.eq.${days[0]}`);
    } else if (days && type === "timestamp") {
      conditions.push(`and(${name}.gte.${days[0]},${name}.lt.${days[1]})`);
    }
  }

  return conditions.length > 0 ? conditions.join(",") : null;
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
