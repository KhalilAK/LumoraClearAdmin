import { Fragment, useState } from "react";
import { api, type AuditLogRow } from "../api/client";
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

export function Logs() {
  const [search, setSearch] = useState("");
  const [show, setShow] = useState<"all" | "failed">("all");
  const failed = show === "failed";

  const list = useInfiniteList<AuditLogRow>(
    JSON.stringify([search, show]),
    async (offset, limit) => {
      const res = await api.getLogs({ q: search, failed, limit, offset });
      const end = offset + res.rows.length;
      // Warm the next batch so scrolling doesn't have to wait for it.
      if (end < res.total) api.prefetchLogs({ q: search, failed, limit: BATCH_SIZE, offset: end });
      return { rows: res.rows, total: res.total, hasMore: end < res.total };
    },
    (log) => log.id
  );

  return (
    <div className="page-stack">
      <div>
        <h1 className="page-title">Logs</h1>
        <p className="page-subtitle">Account and data activity, newest first.</p>
      </div>

      <div className="filter-row">
        <SearchBox label="Search logs" hint="action, ID, IP or date" onSearch={setSearch} />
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
            <p className="empty-state">{search ? `Nothing matches "${search}".` : failed ? "No failed activity." : "No activity recorded yet."}</p>
          ) : (
            <table className="log-table">
              <thead>
                <tr>
                  <th scope="col">Time</th>
                  <th scope="col">Action</th>
                  <th scope="col">Result</th>
                  <th scope="col">User</th>
                  <th scope="col">Target</th>
                  <th scope="col">Device</th>
                  <th scope="col">IP address</th>
                </tr>
              </thead>
              <tbody>
                {groupByDay(list.rows, (log) => log.timestamp).map((group) => (
                  <Fragment key={group.day}>
                    <tr className="day-row">
                      <th colSpan={7}>{group.day}</th>
                    </tr>
                    {group.items.map((log) => (
                      <LogRow key={log.id} log={log} />
                    ))}
                  </Fragment>
                ))}
              </tbody>
            </table>
          )}
          <ListFooter list={list} />
        </section>
      )}
    </div>
  );
}

function LogRow({ log }: { log: AuditLogRow }) {
  const target = log.target_type ? `${fieldLabel(log.target_type)}${log.target_id !== null ? ` ${shortId(log.target_id)}` : ""}` : "—";

  return (
    <tr>
      <td className="log-time" title={formatDateTime(log.timestamp)}>
        {formatTime(log.timestamp)}
      </td>
      <td className="log-action">
        <span className="log-action-name" title={log.action}>
          {formatAction(log.action)}
        </span>
        {!log.success && log.error_message && <span className="log-error">{log.error_message}</span>}
        {log.notes && <span className="log-note">{log.notes}</span>}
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
      <td data-label="User" title={log.user_id ?? undefined}>
        {log.user_id !== null ? shortId(log.user_id) : "System"}
      </td>
      <td data-label="Target" title={log.target_id ?? undefined}>
        {target}
      </td>
      <td data-label="Device" title={log.user_agent ?? undefined}>
        {summarizeUserAgent(log.user_agent) ?? "—"}
      </td>
      <td data-label="IP address" className="num">
        {log.ip_address ?? "—"}
      </td>
    </tr>
  );
}
