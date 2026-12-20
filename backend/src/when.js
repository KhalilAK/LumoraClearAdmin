// Understands dates and times typed into a search box, in the time zone of the
// person searching: "12/20/2026", "12/20", "Dec 20, 2026", "today", "1:30",
// "1:30 PM", "13:30", "1pm", or a date and a time together.

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const WEEKDAY = /^(sunday|monday|tuesday|wednesday|thursday|friday|saturday|sun|mon|tues?|wed|thur?s?|fri|sat)\s+/;

const formatters = new Map();
function formatter(timeZone) {
  if (!formatters.has(timeZone)) {
    const options = { hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" };
    formatters.set(timeZone, new Intl.DateTimeFormat("en-US", { ...options, timeZone }));
  }
  return formatters.get(timeZone);
}

// ?tz= as a time zone name, or UTC if it isn't one.
export function readTimeZone(value) {
  try {
    if (typeof value === "string" && value.length <= 60) return new Intl.DateTimeFormat("en-US", { timeZone: value }).resolvedOptions().timeZone;
  } catch {
    // not a time zone
  }
  return "UTC";
}

// What a clock and calendar there show at that moment.
function localParts(ms, timeZone) {
  const parts = {};
  for (const { type, value } of formatter(timeZone).formatToParts(ms)) parts[type] = Number(value);
  return parts;
}
const offsetAt = (ms, timeZone) => {
  const p = localParts(ms, timeZone);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ms / 1000) * 1000;
};

// The moments when the clock there shows this: usually one, two in the hour
// repeated when summer time ends, none in the hour skipped when it starts.
function momentsAt({ year, month, day }, hour, minute, timeZone) {
  const asUtc = Date.UTC(year, month - 1, day, hour, minute);
  const offsets = new Set([offsetAt(asUtc - DAY, timeZone), offsetAt(asUtc + DAY, timeZone)]);
  return [...offsets].map((offset) => asUtc - offset).filter((ms) => offsetAt(ms, timeZone) === asUtc - ms);
}
const startOfDay = (date, timeZone) => momentsAt(date, 0, 0, timeZone)[0] ?? Date.UTC(date.year, date.month - 1, date.day) - offsetAt(Date.UTC(date.year, date.month - 1, date.day), timeZone);

const addDays = ({ year, month, day }, days) => {
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() };
};
const isRealDate = ({ year, month, day }) => year >= 1900 && year <= 2200 && addDays({ year, month, day }, 0).month === month && day >= 1;

const DATE_FORMATS = [
  [/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/, (m) => [m[1], m[2], m[3]]],
  [/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})$/, (m) => [m[3], m[1], m[2]]],
  [/^(\d{1,2})\/(\d{1,2})$/, (m) => [null, m[1], m[2]]],
  [/^([a-z]{3,9})\.? (\d{1,2})(?:st|nd|rd|th)?(?: (\d{4}))?$/, (m) => [m[3], monthNumber(m[1]), m[2]]],
  [/^(\d{1,2})(?:st|nd|rd|th)? ([a-z]{3,9})\.?(?: (\d{4}))?$/, (m) => [m[3], monthNumber(m[2]), m[1]]],
];
const monthNumber = (word) => MONTHS.findIndex((name) => name.startsWith(word) || (word === "sept" && name === "september")) + 1;

// The dates meant, or null. Without a year it's that day last, this and next
// year, since due dates can be ahead.
function parseDate(text, today) {
  if (text === "today") return [today];
  if (text === "yesterday") return [addDays(today, -1)];
  for (const [pattern, read] of DATE_FORMATS) {
    const match = pattern.exec(text);
    if (!match) continue;
    const [year, month, day] = read(match).map((part) => (part ? Number(part) : null));
    const years = year === null ? [today.year - 1, today.year, today.year + 1] : [year < 100 ? 2000 + year : year];
    const dates = years.map((y) => ({ year: y, month, day })).filter(isRealDate);
    return dates.length ? dates : null;
  }
  return null;
}

// { hours, minute }, or null. "1:30" could be morning or afternoon, so it's
// both; "1pm" has no minute and means the whole hour.
function parseTime(text) {
  const match = /^(\d{1,2})(?::(\d{2})(?::\d{2})?)? ?(?:([ap])\.?m\.?)?$/.exec(text);
  if (!match || (match[2] === undefined && !match[3])) return null;
  const hour = Number(match[1]);
  const minute = match[2] === undefined ? null : Number(match[2]);
  if (minute > 59) return null;
  if (match[3]) return hour >= 1 && hour <= 12 ? { hours: [(hour % 12) + (match[3] === "p" ? 12 : 0)], minute } : null;
  if (hour > 23) return null;
  return { hours: hour >= 1 && hour <= 12 ? [hour % 12, (hour % 12) + 12] : [hour], minute };
}

// { dates, time, timeZone } with dates or time null when not given, or null if
// the text isn't a date or time.
export function parseWhen(q, timeZone) {
  // \s also covers the special space some browsers put before "PM".
  const text = q.toLowerCase().replace(/[\s,]+/g, " ").trim().replace(WEEKDAY, "");
  const now = localParts(Date.now(), timeZone);
  const today = { year: now.year, month: now.month, day: now.day };

  const time = parseTime(text);
  if (time) return { dates: null, time, timeZone };
  const dates = parseDate(text, today);
  if (dates) return { dates, time: null, timeZone };

  const parts = text.split(" ");
  for (let i = 1; i < parts.length; i++) {
    const before = parts.slice(0, i).join(" ").replace(/ at$/, "");
    const after = parts.slice(i).join(" ").replace(/^at /, "");
    for (const [d, t] of [[before, after], [after, before]]) {
      const both = { dates: parseDate(d, today), time: parseTime(t), timeZone };
      if (both.dates && both.time) return both;
    }
  }
  return null;
}

// [start, end) pairs in milliseconds covering `time` (or all day) on each date.
function rangesOn(dates, time, timeZone) {
  if (!time) return dates.map((date) => [startOfDay(date, timeZone), startOfDay(addDays(date, 1), timeZone)]);
  const length = time.minute === null ? 60 * MINUTE : MINUTE;
  return dates.flatMap((date) => time.hours.flatMap((hour) => momentsAt(date, hour, time.minute ?? 0, timeZone).map((ms) => [ms, ms + length])));
}

// The ranges of a search that names a date.
export const rangesFor = (when) => rangesOn(when.dates, when.time, when.timeZone);

// For a time with no date: its ranges on every day from `oldest` to now, newest
// first, in groups small enough for one database request each.
const DAYS_PER_GROUP = 50;
export function dailyRanges(when, oldest) {
  const groups = [];
  const p = localParts(Date.now(), when.timeZone);
  for (let back = 0; ; back += DAYS_PER_GROUP) {
    const dates = Array.from({ length: DAYS_PER_GROUP }, (_, i) => addDays({ year: p.year, month: p.month, day: p.day }, -back - i));
    groups.push(rangesOn(dates, when.time, when.timeZone));
    if (startOfDay(dates.at(-1), when.timeZone) <= oldest) return groups;
  }
}

// Whether a stored date ("2026-12-20") or moment matches, for data in memory.
export function matchesWhen(value, when) {
  if (typeof value !== "string") return false;
  const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  const ms = day ? NaN : Date.parse(value);
  if (!day && (Number.isNaN(ms) || !/^\d{4}-\d{2}-\d{2}T/.test(value))) return false;
  if (day && when.time) return false;
  const p = day ? { year: Number(day[1]), month: Number(day[2]), day: Number(day[3]) } : localParts(ms, when.timeZone);
  if (when.dates && !when.dates.some((d) => d.year === p.year && d.month === p.month && d.day === p.day)) return false;
  return !when.time || (when.time.hours.includes(p.hour) && (when.time.minute === null || when.time.minute === p.minute));
}
