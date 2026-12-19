import { Fragment, useEffect, useRef, useState } from "react";
import { api, ApiError, type EndpointHealth, type HealthRange, type RequestLogRow } from "../api/client";
import { Skeleton } from "../components/Skeleton";
import { ListFooter } from "../components/ListFooter";
import { SearchBox } from "../components/SearchBox";
import { Segmented } from "../components/Segmented";
import { CheckIcon, CloseIcon, RefreshIcon } from "../components/Icons";
import { formatDateTime, formatTime, groupByDay, statusText } from "../utils/format";
import { useInfiniteList } from "../utils/useInfiniteList";

const REFRESH_MS = 15_000;

const RANGES: { value: HealthRange; label: string; phrase: string }[] = [
  { value: "24h", label: "24 hours", phrase: "in the last 24 hours" },
  { value: "7d", label: "7 days", phrase: "in the last 7 days" },
  { value: "30d", label: "30 days", phrase: "in the last 30 days" },
];

type Target = { method: string; endpoint: string };

function endpointName(endpoint: string): string {
  return endpoint === "(no such endpoint)" ? "Address that doesn't exist" : endpoint;
}

function formatMs(ms: number): string {
  return ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`;
}

export function Health() {
  const [range, setRange] = useState<HealthRange>("24h");
  const [endpoints, setEndpoints] = useState<EndpointHealth[] | null>(null);
  const [target, setTarget] = useState<Target | null>(null);
  const [show, setShow] = useState<"all" | "failed">("all");
  const [search, setSearch] = useState("");
  const [paused, setPaused] = useState(false);
  const requestsRef = useRef<HTMLElement>(null);
  const [tick, setTick] = useState(0);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [endpointsError, setEndpointsError] = useState<string | null>(null);

  const list = useInfiniteList<RequestLogRow>(
    JSON.stringify([target, show, search]),
    async (offset, limit) => {
      const res = await api.getRequestLogs({ q: search, failed: show === "failed", ...target, limit, offset });
      return { rows: res.rows, total: res.total, hasMore: offset + res.rows.length < res.total };
    },
    (row) => row.id
  );

  // Keeps itself current, but only while the tab is actually being looked at.
  useEffect(() => {
    const timer = setInterval(() => {
      if (!document.hidden) setTick((n) => n + 1);
    }, REFRESH_MS);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    let cancelled = false;
    api
      .getEndpointHealth(range)
      .then((res) => {
        if (cancelled) return;
        setEndpoints(res);
        setEndpointsError(null);
        setUpdatedAt(new Date().toISOString());
      })
      .catch((err) => !cancelled && setEndpointsError(err instanceof ApiError ? err.message : "Failed to load endpoints"));
    return () => {
      cancelled = true;
    };
  }, [range, tick]);

  // Keep the request list live while its start is on screen. Once someone has
  // scrolled into it, leave it alone so rows don't move while they read.
  useEffect(() => {
    if (tick === 0) return;
    const reading = (requestsRef.current?.getBoundingClientRect().top ?? 0) < 0;
    setPaused(reading);
    if (!reading && !list.loading) list.refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick]);

  function showNewest() {
    setPaused(false);
    list.refresh();
    requestsRef.current?.scrollIntoView();
  }

  function changeRange(next: HealthRange) {
    if (next === range) return;
    setRange(next);
    setEndpoints(null); // don't show the old range's numbers under the new one
  }

  function openEndpoint(entry: EndpointHealth) {
    setTarget({ method: entry.method, endpoint: entry.endpoint });
    setShow("all");
    requestsRef.current?.scrollIntoView();
  }

  const phrase = RANGES.find((r) => r.value === range)!.phrase;

  return (
    <div className="page-stack">
      <div className="toolbar-row">
        <div>
          <h1 className="page-title">Health</h1>
          <p className="page-subtitle">
            {updatedAt ? `Updated ${formatTime(updatedAt)}. Refreshes every 15 seconds.` : "Every endpoint the app calls, and how it responds."}
          </p>
        </div>
        <div className="db-actions">
          <Segmented label="Time range" options={RANGES} value={range} onChange={changeRange} />
          <button className="btn-secondary" onClick={() => setTick((n) => n + 1)}>
            <RefreshIcon size={15} />
            Refresh
          </button>
        </div>
      </div>

      {endpointsError && <div className="error-banner">{endpointsError}</div>}
      {!endpoints && !endpointsError && <LoadingCard />}
      {endpoints && <Overview endpoints={endpoints} phrase={phrase} />}

      {endpoints && endpoints.length > 0 && (
        <section className="page-section">
          <h2 className="section-title">Endpoints</h2>
          <div className="card card-flush">
            <table className="log-table">
              <thead>
                <tr>
                  <th scope="col">Endpoint</th>
                  <th scope="col">Health</th>
                  <th scope="col">Requests</th>
                  <th scope="col">Failed</th>
                  <th scope="col">Responses</th>
                  <th scope="col">Average</th>
                  <th scope="col">Slowest</th>
                </tr>
              </thead>
              <tbody>
                {endpoints.map((entry) => (
                  <tr key={`${entry.method} ${entry.endpoint}`}>
                    <td className="log-action">
                      <button className="record-open" onClick={() => openEndpoint(entry)} title="Show its requests">
                        <span className="method">{entry.method}</span> {endpointName(entry.endpoint)}
                      </button>
                    </td>
                    <td className="log-result">
                      <HealthBadge entry={entry} />
                    </td>
                    <td data-label="Requests" className="num">
                      {entry.requests.toLocaleString()}
                    </td>
                    <td data-label="Failed" className="num">
                      {entry.failures.toLocaleString()}
                    </td>
                    <td data-label="Responses" className="num log-message">
                      {Object.entries(entry.statuses).map(([status, count]) => (
                        <span key={status} className="response-count">
                          {count.toLocaleString()} × {status} {statusText(Number(status))}
                        </span>
                      ))}
                    </td>
                    <td data-label="Average" className="num">
                      {formatMs(entry.totalMs / Math.max(1, entry.requests))}
                    </td>
                    <td data-label="Slowest" className="num">
                      {formatMs(entry.maxMs)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className="page-section" id="requests" ref={requestsRef}>
        <div className="toolbar-row">
          <div>
            <h2 className="section-title">Recent requests</h2>
            {target && (
              <p className="page-subtitle">
                Only {target.method} {endpointName(target.endpoint)}.{" "}
                <button className="record-open" onClick={() => setTarget(null)}>
                  Show all endpoints
                </button>
              </p>
            )}
          </div>
          <Segmented
            label="Which requests"
            options={[
              { value: "all", label: "All" },
              { value: "failed", label: "Failed only" },
            ]}
            value={show}
            onChange={setShow}
          />
        </div>

        <SearchBox label="Search requests" hint="endpoint, status or message" onSearch={setSearch} />

        {!list.rows && list.error && <div className="error-banner">{list.error}</div>}
        {!list.rows && !list.error && <LoadingCard />}
        {list.rows && (
          <div className="card card-flush" aria-busy={list.loading}>
            {list.rows.length === 0 ? (
              <p className="empty-state">
                {search ? `Nothing matches "${search}".` : show === "failed" ? "No failed requests." : "No requests recorded yet."}
              </p>
            ) : (
              <RequestTable rows={list.rows} />
            )}
            <ListFooter list={list} />
          </div>
        )}
        {paused && (
          <button className="btn-primary show-newest" onClick={showNewest}>
            Show newest
          </button>
        )}
      </section>
    </div>
  );
}

function LoadingCard() {
  return (
    <div className="card skeleton-list">
      {Array.from({ length: 5 }).map((_, i) => (
        <Skeleton key={i} height={36} />
      ))}
    </div>
  );
}

// The answer to "is everything OK?" in one sentence, then the numbers behind it.
function Overview({ endpoints, phrase }: { endpoints: EndpointHealth[]; phrase: string }) {
  const sum = (pick: (e: EndpointHealth) => number) => endpoints.reduce((total, e) => total + pick(e), 0);
  const requests = sum((e) => e.requests);
  const failures = sum((e) => e.failures);
  const broken = endpoints.filter((e) => e.serverErrors > 0).length;

  if (requests === 0) return <p className="card empty-state">No requests {phrase}.</p>;

  return (
    <section className="card overview">
      <p className="overview-headline">
        {broken > 0 ? (
          <span className="status status-error">
            <CloseIcon size={18} />
            {broken === 1 ? "1 endpoint has server errors" : `${broken} endpoints have server errors`}
          </span>
        ) : (
          <span className="status status-success">
            <CheckIcon size={18} />
            No server errors {phrase}
          </span>
        )}
      </p>
      <dl className="overview-numbers">
        <div>
          <dt>Requests</dt>
          <dd>{requests.toLocaleString()}</dd>
        </div>
        <div>
          <dt>Failed</dt>
          <dd>
            {failures.toLocaleString()} <span className="meta-text">({((failures / requests) * 100).toFixed(1)}%)</span>
          </dd>
        </div>
        <div>
          <dt>Average response</dt>
          <dd>{formatMs(sum((e) => e.totalMs) / requests)}</dd>
        </div>
      </dl>
    </section>
  );
}

// 5xx means our server broke. 4xx means it turned the request away (wrong
// password, missing page), which is often normal, so it isn't shown as an outage.
function HealthBadge({ entry }: { entry: EndpointHealth }) {
  if (entry.serverErrors > 0) {
    return (
      <span className="status status-error">
        <CloseIcon size={14} />
        Server errors
      </span>
    );
  }
  if (entry.failures > 0) {
    return <span className="status status-warning">{entry.failures >= entry.requests ? "All rejected" : "Some rejected"}</span>;
  }
  return (
    <span className="status status-success">
      <CheckIcon size={14} />
      Working
    </span>
  );
}

function RequestTable({ rows }: { rows: RequestLogRow[] }) {
  return (
    <table className="log-table">
      <thead>
        <tr>
          <th scope="col">Time</th>
          <th scope="col">Endpoint</th>
          <th scope="col">Status</th>
          <th scope="col">Message</th>
          <th scope="col">Took</th>
        </tr>
      </thead>
      <tbody>
        {groupByDay(rows, (row) => row.created_at).map((group) => (
          <Fragment key={group.day}>
            <tr className="day-row">
              <th colSpan={5}>{group.day}</th>
            </tr>
            {group.items.map((row) => (
              <RequestRow key={row.id} row={row} />
            ))}
          </Fragment>
        ))}
      </tbody>
    </table>
  );
}

function RequestRow({ row }: { row: RequestLogRow }) {
  const tone = row.status >= 500 ? "error" : row.failed ? "warning" : "success";
  const message = row.user_message ?? row.error_message ?? statusMeaning(row.status);
  const technical = [row.user_message ? row.error_message : null, row.error_type, row.error_code, row.error_location].filter(Boolean);

  return (
    <tr>
      <td className="log-time" title={formatDateTime(row.created_at)}>
        {new Date(row.created_at).toLocaleTimeString(undefined, { timeStyle: "medium" })}
      </td>
      <td className="log-action">
        <span className="log-action-name">
          <span className="method">{row.method}</span> {endpointName(row.endpoint)}
        </span>
      </td>
      <td className="log-result">
        <span className={`status status-${tone}`}>
          {row.status} {statusText(row.status)}
        </span>
      </td>
      <td data-label="Message" className="log-message">
        {message}
        {technical.length > 0 && <span className="log-note">{technical.join(" · ")}</span>}
      </td>
      <td data-label="Took" className="num">
        {formatMs(row.duration_ms)}
      </td>
    </tr>
  );
}

// Most requests are logged without a message, so say what the code means.
function statusMeaning(status: number): string {
  if (status === 400 || status === 422) return "The request was missing something or not valid";
  if (status === 401) return "Not signed in, or the details were wrong";
  if (status === 403) return "Signed in, but not allowed to do this";
  if (status === 404) return "Nothing exists at this address";
  if (status === 429) return "Too many requests in a short time";
  if (status >= 500) return "The server hit an error";
  if (status >= 400) return "The request was turned away";
  if (status === 304) return "Nothing new since the last request";
  return "Completed normally";
}
