import { Fragment, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api, type AuditLogRow, type LogsResponse } from "../api/client";
import { Skeleton } from "../components/Skeleton";
import { ListFooter } from "../components/ListFooter";
import { SearchBox } from "../components/SearchBox";
import { Segmented } from "../components/Segmented";
import { CheckIcon, CloseIcon } from "../components/Icons";
import { formatAction, formatDateTime, formatTime, fieldLabel, groupByDay, shortId } from "../utils/format";
import { BATCH_SIZE, useInfiniteList } from "../utils/useInfiniteList";

// Best-effort, dependency-free summary of a raw user-agent string — good
// enough for a log line, not meant to be a full UA parser.
function summarizeUserAgent(ua: string | null): string | null {
  if (!ua) return null;

  let os = "Unknown OS";
  if (/Windows/.test(ua)) os = "Windows";
  else if (/iPhone|iPad/.test(ua)) os = "iOS";
  else if (/Mac OS X/.test(ua)) os = "macOS";
  else if (/Android/.test(ua)) os = "Android";
  else if (/Linux/.test(ua)) os = "Linux";

  let browser = "Unknown browser";
  if (/Edg\//.test(ua)) browser = "Edge";
  else if (/Chrome\//.test(ua)) browser = "Chrome";
  else if (/Firefox\//.test(ua)) browser = "Firefox";
  else if (/Safari\//.test(ua) && !/Chrome/.test(ua)) browser = "Safari";

  return `${browser} on ${os}`;
}

type Tab = "all" | "admin";

const TABS: { value: Tab; label: string }[] = [
  { value: "all", label: "All activity" },
  { value: "admin", label: "Admin activity" },
];

// The open tab lives in the address: /logs?tab=admin
export function Logs() {
  const [params, setParams] = useSearchParams();
  const tab: Tab = params.get("tab") === "admin" ? "admin" : "all";

  return (
    <div className="page-stack">
      <div className="toolbar-row">
        <div>
          <h1 className="page-title">Logs</h1>
          <p className="page-subtitle">
            {tab === "admin" ? "Logins, records viewed and changes made on this site, newest first." : "Account and data activity, newest first."}
          </p>
        </div>
        <Segmented label="Logs view" options={TABS} value={tab} onChange={(next) => setParams(next === "admin" ? { tab: next } : {})} />
      </div>
      <LogList key={tab} admin={tab === "admin"} />
    </div>
  );
}

// Why Who shows roles instead of names (see backend/src/names.js).
const NAME_PROBLEMS = {
  missing: "Names aren't shown: ENCRYPTION_KEY isn't set on the admin server (Render). Add the app's key there.",
  invalid: "Names aren't shown: the admin server's ENCRYPTION_KEY isn't 64 letters and numbers. Paste only the key itself.",
  mismatch: "Names aren't shown: the admin server's ENCRYPTION_KEY isn't the one the app uses.",
};

function LogList({ admin }: { admin: boolean }) {
  const [search, setSearch] = useState("");
  const [show, setShow] = useState<"all" | "failed">("all");
  const failed = show === "failed";
  const [names, setNames] = useState<LogsResponse["names"]>();

  const list = useInfiniteList<AuditLogRow>(
    JSON.stringify([admin, search, show]),
    async (offset, limit) => {
      const res = await api.getLogs({ admin, q: search, failed, limit, offset });
      setNames(res.names);
      const end = offset + res.rows.length;
      // Warm the next batch so scrolling doesn't have to wait for it.
      if (end < res.total) api.prefetchLogs({ admin, q: search, failed, limit: BATCH_SIZE, offset: end });
      return { rows: res.rows, total: res.total, hasMore: end < res.total };
    },
    (log) => log.id
  );

  return (
    <>
      <div className="filter-row">
        <SearchBox label="Search logs" hint="action, ID, IP, date or time" onSearch={setSearch} />
        <Segmented
          label="Which logs"
          options={[
            { value: "all", label: "All" },
            { value: "failed", label: "Failed only" },
          ]}
          value={show}
          onChange={setShow}
        />
      </div>

      {admin && names && names !== "ok" && <div className="info-banner">{NAME_PROBLEMS[names]}</div>}
      {!list.rows && list.error && <div className="error-banner">{list.error}</div>}

      {!list.rows && !list.error && (
        <section className="card">
          <div className="skeleton-list">
            {Array.from({ length: 8 }).map((_, i) => (
              <Skeleton key={i} height={40} />
            ))}
          </div>
        </section>
      )}

      {list.rows && (
        <section className="card card-flush" aria-busy={list.loading}>
          {list.rows.length === 0 ? (
            <p className="empty-state">{search ? `Nothing matches "${search}".` : failed ? "No failed activity." : admin ? "No admin activity recorded yet." : "No activity recorded yet."}</p>
          ) : (
            <table className="log-table">
              <thead>
                <tr>
                  <th scope="col">Time</th>
                  <th scope="col">Action</th>
                  <th scope="col">Result</th>
                  <th scope="col">{admin ? "Who" : "User"}</th>
                  {!admin && <th scope="col">Target</th>}
                  <th scope="col">Device</th>
                  <th scope="col">IP address</th>
                </tr>
              </thead>
              <tbody>
                {groupByDay(list.rows, (log) => log.timestamp).map((group) => (
                  <Fragment key={group.day}>
                    <tr className="day-row">
                      <th colSpan={admin ? 6 : 7}>{group.day}</th>
                    </tr>
                    {group.items.map((log) => (
                      <LogRow key={log.id} log={log} admin={admin} />
                    ))}
                  </Fragment>
                ))}
              </tbody>
            </table>
          )}
          <ListFooter list={list} />
        </section>
      )}
    </>
  );
}

const CHANGES: [RegExp, string][] = [
  [/^\/api\/theme\//, "App colors"],
  [/^\/api\/card-style/, "Box style"],
  [/^\/api\/(dashboard|page)-layout/, "Screen order"],
  [/^\/api\/page-content\//, "App text"],
  [/^\/api\/design\/draft/, "Draft"],
  [/^\/api\/design\/images/, "Picture uploaded"],
  [/^\/api\/design\/history/, "Version saved"],
  [/^\/api\/design/, "Text, boxes and pictures"],
];

// What an admin did, in words. Changes are recorded as the request that made
// them, such as "PUT /api/theme/colors" (see audit.js in the backend).
function adminDetail(log: AuditLogRow): string | null {
  if (log.action === "ADMIN_CHANGED") {
    const path = log.notes?.split(" ")[1] ?? "";
    return CHANGES.find(([pattern]) => pattern.test(path))?.[1] ?? log.notes;
  }
  if (log.action === "ADMIN_RECORDS_VIEWED" && log.target_type) return `${fieldLabel(log.target_type)}: ${log.notes}`;
  return log.notes;
}

function LogRow({ log, admin }: { log: AuditLogRow; admin: boolean }) {
  const notes = admin ? adminDetail(log) : log.notes;
  const target = log.target_type ? `${fieldLabel(log.target_type)}${log.target_id !== null ? ` ${shortId(log.target_id)}` : ""}` : "—";

  return (
    <tr>
      <td className="log-time" title={formatDateTime(log.timestamp)}>
        {formatTime(log.timestamp)}
      </td>
      <td className="log-action">
        <span className="log-action-name" title={log.action}>
          {formatAction(admin ? log.action.replace(/^ADMIN_/, "") : log.action)}
        </span>
        {!log.success && log.error_message && <span className="log-error">{log.error_message}</span>}
        {notes && <span className="log-note">{notes}</span>}
      </td>
      <td className="log-result">
        {log.success ? (
          <span className="status status-success">
            <CheckIcon size={14} />
            Success
          </span>
        ) : (
          <span className="status status-error">
            <CloseIcon size={14} />
            Failed
          </span>
        )}
      </td>
      <td data-label={admin ? "Who" : "User"} title={log.user_id ?? undefined}>
        {admin && log.who ? log.who : log.user_id !== null ? shortId(log.user_id) : "System"}
      </td>
      {!admin && (
        <td data-label="Target" title={log.target_id ?? undefined}>
          {target}
        </td>
      )}
      <td data-label="Device" title={log.user_agent ?? undefined}>
        {summarizeUserAgent(log.user_agent) ?? "—"}
      </td>
      <td data-label="IP address" className="num">
        {log.ip_address ?? "—"}
      </td>
    </tr>
  );
}
