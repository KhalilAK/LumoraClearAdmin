// Defaults to "" (relative /api/... requests) so the browser always sees the
// API as same-origin — proxied to the real backend by vite.config.ts in dev
// and vercel.json in production. That keeps the session cookie first-party;
// calling the backend's own domain directly makes it a cross-site cookie,
// which iOS Safari/Chrome (both WebKit) block by default (this is what broke
// mobile login). Only set VITE_API_BASE_URL to bypass the proxy on purpose.
import { cached, invalidate, prefetch } from "./cache";

const API_BASE = import.meta.env.VITE_API_BASE_URL || "";
export const SESSION_ENDED = "lumora-session-ended";

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    ...init,
  });

  if (!res.ok) {
    let message = res.statusText;
    try {
      const body = await res.json();
      message = body.error || message;
    } catch {
      // response wasn't JSON — fall back to statusText
    }
    // The session ended, for example after 12 hours. AuthContext shows the login page.
    if (res.status === 401 && !path.startsWith("/api/auth/")) window.dispatchEvent(new Event(SESSION_ENDED));
    throw new ApiError(res.status, message);
  }

  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

// "?a=1&b=2", leaving out anything empty. A search also sends the time zone, so
// dates and times mean the ones shown on screen.
function queryString(params: Record<string, string | number | boolean | undefined>): string {
  const query = new URLSearchParams();
  for (const [name, value] of Object.entries(params)) if (value) query.set(name, String(value));
  if (params.q) query.set("tz", Intl.DateTimeFormat().resolvedOptions().timeZone);
  return `?${query}`;
}

const tableRowsPath = (key: string, q: string, limit: number, offset: number) =>
  `/api/tables/${encodeURIComponent(key)}/rows${queryString({ q, limit, offset })}`;
const logsPath = (options: LogOptions) => `/api/logs${queryString({ ...options })}`;
const updatesPath = (repoKey: string, branch: string, q: string, page: number, perPage: number) =>
  `/api/logs/updates/${encodeURIComponent(repoKey)}${queryString({ branch, q, page, per_page: perPage })}`;

// Cached reads are stored under their own path.
const cachedGet = <T>(path: string) => cached(path, () => request<T>(path));
const prefetchGet = (path: string) => prefetch(path, () => request(path));

export const api = {
  login: (email: string, password: string) =>
    request<{ ok: true; role: string }>("/api/auth/login", { method: "POST", body: JSON.stringify({ email, password }) }),
  logout: () => request<{ ok: true }>("/api/auth/logout", { method: "POST" }),
  me: () => request<{ authenticated: boolean; role?: string }>("/api/auth/me"),
  // Adds "opened this page" to Admin activity. Never worth bothering anyone over.
  recordVisit: (page: string, tab: string | null) =>
    request<void>("/api/activity/visit", { method: "POST", body: JSON.stringify({ page, tab }) }).catch(() => {}),

  listTables: () => request<TableMeta[]>("/api/tables"),
  getTableRows: (key: string, q: string, limit: number, offset: number) =>
    cachedGet<TableRowsResponse>(tableRowsPath(key, q, limit, offset)),
  prefetchTableRows: (key: string, q: string, limit: number, offset: number) => prefetchGet(tableRowsPath(key, q, limit, offset)),
  forgetTableRows: (key: string) => invalidate(`/api/tables/${encodeURIComponent(key)}/`),

  getThemeColors: () => request<ThemeColorsResponse>("/api/theme/colors"),
  putThemeColors: (mode: "light" | "dark", colors: Record<string, string>) =>
    request<Record<string, unknown>>("/api/theme/colors", { method: "PUT", body: JSON.stringify({ mode, colors }) }),

  getLogs: (options: LogOptions) => cachedGet<LogsResponse>(logsPath(options)),
  prefetchLogs: (options: LogOptions) => prefetchGet(logsPath(options)),
  getEndpointHealth: (range: HealthRange) => request<EndpointHealth[]>(`/api/monitor/endpoints?range=${range}`),
  getRequestLogs: (options: ListOptions & { method?: string; endpoint?: string }) =>
    request<RequestLogsResponse>(`/api/monitor/requests${queryString({ ...options })}`),
  getRepos: () => request<RepoOption[]>("/api/logs/repos"),
  getBranches: (repoKey: string) => cachedGet<string[]>(`/api/logs/updates/${encodeURIComponent(repoKey)}/branches`),
  // An empty branch means all of them.
  getUpdates: (repoKey: string, branch: string, q: string, page: number, perPage: number) =>
    cachedGet<UpdatesResponse>(updatesPath(repoKey, branch, q, page, perPage)),
  prefetchUpdates: (repoKey: string, branch: string, q: string, page: number, perPage: number) =>
    prefetchGet(updatesPath(repoKey, branch, q, page, perPage)),
  getWebsitePages: () => request<WebsitePages>("/api/website/pages"),
  getWebsiteSiteFiles: () => request<WebsiteSiteFiles>("/api/website/site-files"),
  getWebsiteSpeed: (path: string, strategy: "mobile" | "desktop") =>
    request<PageSpeed>(`/api/website/speed${queryString({ path, strategy })}`),
  getDashboardLayout: () => request<DashboardLayoutResponse>("/api/dashboard-layout"),
  putDashboardLayout: (order: string[]) =>
    request<DashboardLayoutResponse>("/api/dashboard-layout", { method: "PUT", body: JSON.stringify({ order }) }),

  getPageLayout: (pageKey: string) => request<PageLayoutResponse>(`/api/page-layout/${encodeURIComponent(pageKey)}`),
  putPageLayout: (pageKey: string, order: string[]) =>
    request<PageLayoutResponse>(`/api/page-layout/${encodeURIComponent(pageKey)}`, { method: "PUT", body: JSON.stringify({ order }) }),

  // Saved text for every screen: { pageKey: { key: text } }.
  getAllPageContent: () => request<Record<string, Record<string, string>>>("/api/page-content"),
  putPageContent: (pageKey: string, content: Record<string, string>) =>
    request<PageContentResponse>(`/api/page-content/${encodeURIComponent(pageKey)}`, { method: "PUT", body: JSON.stringify({ content }) }),

  getDesign: () => request<DesignResponse>("/api/design"),
  putDesign: (changes: DesignChanges) => request<Design>("/api/design", { method: "PUT", body: JSON.stringify(changes) }),
  putDesignDraft: (edits: object | null) => request<{ ok: true }>("/api/design/draft", { method: "PUT", body: JSON.stringify({ edits }) }),
  getImages: () => request<AppImage[]>("/api/design/images"),
  addImage: (image: { data: string; width: number; height: number }) => request<AppImage>("/api/design/images", { method: "POST", body: JSON.stringify(image) }),
  imageUrl: (id: string) => `${API_BASE}/api/design/images/${id}`,
  getVersions: () => request<DesignVersion[]>("/api/design/history"),
  getVersion: (id: string) => request<Record<string, unknown>>(`/api/design/history/${encodeURIComponent(id)}`),
  addVersion: (values: object, note?: string) =>
    request<{ ok: true }>("/api/design/history", { method: "POST", body: JSON.stringify({ values, note }) }),

  getCardStyle: () => request<CardStyleResponse>("/api/card-style"),
  putCardStyle: (mode: "light" | "dark", style: Partial<CardStyleFields>) =>
    request<CardStyleRow>("/api/card-style", { method: "PUT", body: JSON.stringify({ mode, style }) }),
};

// What to show instead of an icon or picture: one of the two.
export interface Swap {
  icon?: string;
  image?: string; // the ID of an upload
}

export interface AppImage {
  id: string;
  width: number;
  height: number;
}

// Edits to one text, box, button, icon or image. Matches ItemEdit in the app's
// app/Context/Editable.tsx.
export interface ItemEdit {
  text?: Record<string, string>; // original wording -> new wording
  swap?: Record<string, Swap>; // by the icon's original name, or "image"
  style?: Record<string, string | number>;
  light?: Record<string, string | number>; // colors, per theme
  dark?: Record<string, string | number>;
  hidden?: boolean;
}

export interface Design {
  items: Record<string, ItemEdit>;
  texts: Record<string, string>; // the same, for everywhere the wording is used
}

// null takes an edit out.
export interface DesignChanges {
  items: Record<string, ItemEdit | null>;
  texts: Record<string, string | null>;
}

export interface DesignResponse extends Design {
  available: boolean; // false until the app's server has created the tables
  draft: Record<string, unknown> | null;
}

export interface DesignVersion {
  id: string;
  note: string | null;
  created_at: string;
}

// Shared by the log lists: one batch, optionally searched or failures only.
export interface ListOptions {
  limit: number;
  offset: number;
  q?: string;
  failed?: boolean;
}

export interface LogOptions extends ListOptions {
  admin?: boolean; // only what was done on this site
}

export interface ColumnMeta {
  name: string;
  type: string;
  nullable: boolean;
  fk?: string;
  description?: string;
}

export interface TableMeta {
  key: string;
  group?: string;
  tableName: string;
  displayName: string;
  primaryKey: string;
  description: string | null;
  columns: ColumnMeta[];
}

export interface TableRowsResponse {
  rows: Record<string, unknown>[];
  total: number;
  limit: number;
  offset: number;
}

export interface ThemeColorRow {
  mode: "light" | "dark";
  background: string;
  secondaryBackground: string;
  boxBackground: string;
  text: string;
  secondaryText: string;
  invertText: string;
  tint: string;
  buttonColor: string;
  baseColor: string;
  error: string;
  errorLightLight: string;
  pending: string;
  paid: string;
  shadow: string;
  updated_at: string;
}

export interface ThemeColorsResponse {
  light: ThemeColorRow | null;
  dark: ThemeColorRow | null;
}

export interface AuditLogRow {
  id: string;
  user_id: string | null;
  action: string;
  target_type: string | null;
  target_id: string | null;
  ip_address: string | null;
  user_agent: string | null;
  success: boolean;
  error_message: string | null;
  notes: string | null;
  timestamp: string;
  who?: string | null; // admin activity only: "You", a role, or null when the account is gone
}

export interface LogsResponse {
  rows: AuditLogRow[];
  total: number;
  limit: number;
  offset: number;
  names?: "ok" | "missing" | "invalid" | "mismatch"; // admin activity only
}

export type HealthRange = "24h" | "7d" | "30d";

export interface EndpointHealth {
  method: string;
  endpoint: string;
  requests: number;
  failures: number;
  serverErrors: number;
  totalMs: number;
  maxMs: number;
  statuses: Record<string, number>;
}

export interface RequestLogRow {
  id: string;
  created_at: string;
  method: string;
  endpoint: string;
  status: number;
  failed: boolean;
  duration_ms: number;
  user_message: string | null;
  error_type: string | null;
  error_code: string | null;
  error_message: string | null;
  error_location: string | null;
}

export interface RequestLogsResponse {
  rows: RequestLogRow[];
  total: number;
  limit: number;
  offset: number;
}

export interface RepoOption {
  key: string;
  label: string;
}

export interface CommitUpdate {
  sha: string;
  shortSha: string;
  message: string;
  author: string;
  username: string;
  avatar: string | null;
  date: string;
  url: string;
  unmergedBranches?: string[]; // branches it is on while not yet in main
}

export interface UpdatesResponse {
  commits: CommitUpdate[];
  page: number;
  perPage: number;
  hasMore: boolean;
}

// What search engines read about the whole site (backend/src/routes/website.js).
export interface WebsiteSiteFiles {
  site: string;
  robots: { status: number; found: boolean; text: string | null; error?: string };
  sitemap: {
    files: { url: string; status: number; found: boolean; error?: string }[];
    urls: string[];
    checked: { url: string; status: number; to: string | null }[]; // the first 50
  };
  redirects: { from: string; steps: { status: number; to: string }[]; to: string | null; status: number }[];
}

// Google PageSpeed Insights for one page at one size (backend/src/routes/website.js).
export interface PageSpeed {
  path: string;
  strategy: "mobile" | "desktop";
  score: number; // 0 to 100
  metrics: Record<"lcp" | "cls" | "tbt" | "fcp" | "si", { value: number | null; display: string | null }>;
  fixes: { title: string; detail: string | null; savingsMs: number; helpsLayout: boolean }[];
}

export interface WebsitePages {
  site: string; // "https://..."
  pages: { path: string; html?: string; error?: string }[];
}

export interface DashboardLayoutResponse {
  order: string[];
  updatedAt: string | null;
}

export interface PageLayoutResponse {
  pageKey: string;
  order: string[];
  updatedAt: string | null;
}

export interface PageContentResponse {
  pageKey: string;
  content: Record<string, string>;
  updatedAt: string | null;
}

export interface CardStyleFields {
  borderRadius: number;
  borderWidth: number;
  borderColor: string;
  shadowColor: string;
  shadowOpacity: number;
  shadowRadius: number;
  shadowOffsetX: number;
  shadowOffsetY: number;
  elevation: number;
}

export interface CardStyleRow extends CardStyleFields {
  mode: "light" | "dark";
  updated_at: string;
}

export interface CardStyleResponse {
  light: CardStyleRow | null;
  dark: CardStyleRow | null;
}
