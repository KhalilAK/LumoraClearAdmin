// Shared display formatting, so dates and codes read the same on every page.

export function formatTime(value: string): string {
  return new Date(value).toLocaleTimeString(undefined, { timeStyle: "short" });
}

export function formatDateTime(value: string): string {
  return new Date(value).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

// "Today", "Yesterday", or "Monday, December 15" (plus the year if it isn't this one).
export function formatDay(value: string): string {
  const date = new Date(value);
  const now = new Date();
  if (date.toDateString() === now.toDateString()) return "Today";

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString()) return "Yesterday";

  return date.toLocaleDateString(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: date.getFullYear() === now.getFullYear() ? undefined : "numeric",
  });
}

// Splits an already-sorted list into runs that share a calendar day.
export function groupByDay<T>(items: T[], getDate: (item: T) => string): { day: string; items: T[] }[] {
  const groups: { day: string; items: T[] }[] = [];
  for (const item of items) {
    const day = formatDay(getDate(item));
    const last = groups[groups.length - 1];
    if (last?.day === day) last.items.push(item);
    else groups.push({ day, items: [item] });
  }
  return groups;
}

// SCREAMING_SNAKE_CASE action codes -> "Title Case",
// e.g. "PASSWORD_UPDATED" -> "Password Updated".
export function formatAction(action: string): string {
  return action
    .toLowerCase()
    .split("_")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

// UUIDs are unreadable in a table: show the first block, like a commit hash.
export function shortId(id: string): string {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(id) ? id.slice(0, 8) : id;
}

const ACRONYMS: Record<string, string> = { id: "ID", ip: "IP", otp: "OTP", pk: "PK", ms: "(ms)", oid: "OID", dob: "DOB", eob: "EOB" };

// Column name -> readable label: "first_name_id" -> "First name ID",
// "passwordHash" -> "Password hash".
export function fieldLabel(name: string): string {
  const words = name
    .replace(/([a-z])([A-Z])/g, "$1_$2")
    .toLowerCase()
    .split("_")
    .map((word) => ACRONYMS[word] ?? word);
  const label = words.join(" ");
  return label.charAt(0).toUpperCase() + label.slice(1);
}

// Hashes, tokens and ciphertext: long unbroken runs with digits in them. Paths,
// URLs and IP addresses don't match, so they always show whole.
function isToken(value: string): boolean {
  if (value.length < 25 || value.startsWith("/") || !/\d/.test(value) || shortId(value) !== value) return false;
  return /^\$2[aby]\$/.test(value) || /^[\w.=-]+$/.test(value) || /^[A-Za-z0-9+/]+=*$/.test(value);
}

// A database value as short readable text, or null when there's nothing to
// show. Long hashes and tokens keep only their ends; the drawer has them whole.
export function formatValue(value: unknown): string | null {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (Array.isArray(value)) return value.map((v) => formatValue(v) ?? "—").join(", ") || null;
  if (typeof value === "object") {
    return (
      Object.entries(value)
        .map(([key, v]) => `${fieldLabel(key)}: ${formatValue(v) ?? "—"}`)
        .join(" · ") || null
    );
  }
  if (typeof value !== "string") return String(value);
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(value)) return formatDateTime(value);
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    // Built from parts: parsing the string directly would read it as UTC and can shift the day.
    const [year, month, day] = value.split("-").map(Number);
    return new Date(year, month - 1, day).toLocaleDateString(undefined, { dateStyle: "medium" });
  }
  if (isToken(value)) return `${value.slice(0, 10)}…${value.slice(-6)}`;
  return shortId(value);
}

const STATUS_TEXT: Record<number, string> = {
  200: "OK",
  201: "Created",
  202: "Accepted",
  204: "Done",
  304: "Not changed",
  400: "Bad request",
  401: "Not signed in",
  403: "Not allowed",
  404: "Not found",
  409: "Conflict",
  422: "Not valid",
  429: "Too many requests",
  500: "Server error",
  502: "Bad gateway",
  503: "Unavailable",
  504: "Timed out",
};

export function statusText(status: number): string {
  if (STATUS_TEXT[status]) return STATUS_TEXT[status];
  if (status >= 500) return "Server error";
  if (status >= 400) return "Rejected";
  if (status >= 300) return "Redirected";
  return "OK";
}
