// Defaults to "" (relative /api/... requests) so the browser always sees the
// API as same-origin — proxied to the real backend by vite.config.ts in dev
// and vercel.json in production. That keeps the session cookie first-party;
// calling the backend's own domain directly makes it a cross-site cookie,
// which iOS Safari/Chrome (both WebKit) block by default (this is what broke
// mobile login). Only set VITE_API_BASE_URL to bypass the proxy on purpose.
import { cached, prefetch } from "./cache";

const API_BASE = import.meta.env.VITE_API_BASE_URL || "";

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
    throw new ApiError(res.status, message);
  }

  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

const tableRowsKey = (key: string, limit: number, offset: number) => `rows:${key}:${limit}:${offset}`;
const fetchTableRows = (key: string, limit: number, offset: number) =>
  request<TableRowsResponse>(`/api/tables/${encodeURIComponent(key)}/rows?limit=${limit}&offset=${offset}`);
const fetchLogs = (limit: number, offset: number) => request<LogsResponse>(`/api/logs?limit=${limit}&offset=${offset}`);
const fetchUpdates = (repoKey: string, page: number, perPage: number) =>
  request<UpdatesResponse>(`/api/logs/updates/${encodeURIComponent(repoKey)}?page=${page}&per_page=${perPage}`);

export const api = {
  login: (email: string, password: string) =>
    request<{ ok: true; role: string }>("/api/auth/login", { method: "POST", body: JSON.stringify({ email, password }) }),
  logout: () => request<{ ok: true }>("/api/auth/logout", { method: "POST" }),
  me: () => request<{ authenticated: boolean; role?: string }>("/api/auth/me"),

  listTables: () => request<TableMeta[]>("/api/tables"),
  getTableRows: (key: string, limit: number, offset: number) => cached(tableRowsKey(key, limit, offset), () => fetchTableRows(key, limit, offset)),
  prefetchTableRows: (key: string, limit: number, offset: number) => prefetch(tableRowsKey(key, limit, offset), () => fetchTableRows(key, limit, offset)),

  getThemeColors: () => request<ThemeColorsResponse>("/api/theme/colors"),
  putThemeColors: (mode: "light" | "dark", colors: Record<string, string>) =>
    request<Record<string, unknown>>("/api/theme/colors", { method: "PUT", body: JSON.stringify({ mode, colors }) }),

  getLogs: (limit: number, offset: number) => cached(`logs:${limit}:${offset}`, () => fetchLogs(limit, offset)),
  prefetchLogs: (limit: number, offset: number) => prefetch(`logs:${limit}:${offset}`, () => fetchLogs(limit, offset)),
  getRepos: () => request<RepoOption[]>("/api/logs/repos"),
  getUpdates: (repoKey: string, page: number, perPage: number) =>
    cached(`updates:${repoKey}:${page}:${perPage}`, () => fetchUpdates(repoKey, page, perPage)),
  prefetchUpdates: (repoKey: string, page: number, perPage: number) =>
    prefetch(`updates:${repoKey}:${page}:${perPage}`, () => fetchUpdates(repoKey, page, perPage)),
  getDashboardLayout: () => request<DashboardLayoutResponse>("/api/dashboard-layout"),
  putDashboardLayout: (order: string[]) =>
    request<DashboardLayoutResponse>("/api/dashboard-layout", { method: "PUT", body: JSON.stringify({ order }) }),

  getPageLayout: (pageKey: string) => request<PageLayoutResponse>(`/api/page-layout/${encodeURIComponent(pageKey)}`),
  putPageLayout: (pageKey: string, order: string[]) =>
    request<PageLayoutResponse>(`/api/page-layout/${encodeURIComponent(pageKey)}`, { method: "PUT", body: JSON.stringify({ order }) }),

  getPageContent: (pageKey: string) => request<PageContentResponse>(`/api/page-content/${encodeURIComponent(pageKey)}`),
  putPageContent: (pageKey: string, content: Record<string, string>) =>
    request<PageContentResponse>(`/api/page-content/${encodeURIComponent(pageKey)}`, { method: "PUT", body: JSON.stringify({ content }) }),

  getCardStyle: () => request<CardStyleResponse>("/api/card-style"),
  putCardStyle: (mode: "light" | "dark", style: Partial<CardStyleFields>) =>
    request<CardStyleRow>("/api/card-style", { method: "PUT", body: JSON.stringify({ mode, style }) }),
};

export interface ColumnMeta {
  name: string;
  type: string;
  nullable: boolean;
  fk?: string;
  description?: string;
}

export interface TableMeta {
  key: string;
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
  id: number;
  user_id: number | null;
  action: string;
  target_type: string | null;
  target_id: number | null;
  ip_address: string | null;
  user_agent: string | null;
  success: boolean;
  error_message: string | null;
  notes: string | null;
  timestamp: string;
}

export interface LogsResponse {
  rows: AuditLogRow[];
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
}

export interface UpdatesResponse {
  commits: CommitUpdate[];
  page: number;
  perPage: number;
  hasMore: boolean;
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
