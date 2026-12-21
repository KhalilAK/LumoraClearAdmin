import { useEffect, useState, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { ApiError, type PageSpeed } from "../api/client";
import { CommitFeed } from "../components/CommitFeed";
import { CheckIcon, CloseIcon, RefreshIcon } from "../components/Icons";
import { Segmented } from "../components/Segmented";
import { Skeleton } from "../components/Skeleton";
import { CRITERIA } from "../config/wcag";
import { SEO_CHECKS } from "../config/seo";
import { checkSeo, type SeoReport } from "../utils/checkSeo";
import { checkWebsite, type Finding, type Progress, type Report } from "../utils/checkWebsite";
import { formatDateTime } from "../utils/format";

type Tab = "updates" | "compliance" | "seo";

const TABS: { value: Tab; label: string }[] = [
  { value: "updates", label: "Updates" },
  { value: "compliance", label: "Compliance" },
  { value: "seo", label: "SEO" },
];

const SUBTITLES: Record<Tab, string> = {
  updates: "Changes to lumoraclear.com, newest first.",
  compliance: "How lumoraclear.com measures up to WCAG 2.2, levels A and AA.",
  seo: "How lumoraclear.com looks to search engines and in shared links.",
};

// The open tab lives in the address: /website?tab=compliance
export function Website() {
  const [params, setParams] = useSearchParams();
  const tab = TABS.find((t) => t.value === params.get("tab"))?.value ?? "updates";

  return (
    <div className="page-stack">
      <div className="toolbar-row">
        <div>
          <h1 className="page-title">Website</h1>
          <p className="page-subtitle">{SUBTITLES[tab]}</p>
        </div>
        <Segmented label="Website view" options={TABS} value={tab} onChange={(next) => setParams(next === "updates" ? {} : { tab: next })} />
      </div>

      {tab === "updates" ? <CommitFeed repoKey="website" /> : tab === "compliance" ? <Compliance /> : <Seo />}
    </div>
  );
}

const NOT_STARTED: Progress = { percent: 0, page: 0, pages: 0 };

// A check that keeps running, and keeps its last result, while other pages are
// open, so coming back doesn't start over.
interface CheckStore<R> {
  run: (onProgress: (progress: Progress) => void) => Promise<R>;
  last: R | null;
  running: Promise<R> | null;
  progress: Progress;
  show: (progress: Progress) => void; // set by whichever view is open
}

const store = <R,>(run: CheckStore<R>["run"]): CheckStore<R> => ({ run, last: null, running: null, progress: NOT_STARTED, show: () => {} });
const complianceCheck = store(checkWebsite);
const seoCheck = store(checkSeo);

function useCheck<R>(check: CheckStore<R>) {
  const [report, setReport] = useState(check.last);
  const [progress, setProgress] = useState(NOT_STARTED);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [run, setRun] = useState(0); // goes up for each "Check again"

  useEffect(() => {
    if (check.last && run === 0 && !check.running) return;
    let cancelled = false;
    setChecking(true);
    if (!check.running) check.progress = NOT_STARTED;
    setProgress(check.progress);
    setError(null);
    check.show = setProgress;
    check.running ??= check.run((value) => check.show((check.progress = value))).finally(() => (check.running = null));
    check.running
      .then((result) => {
        check.last = result;
        if (!cancelled) setReport(result);
      })
      .catch((err) => !cancelled && setError(err instanceof ApiError ? err.message : "The check couldn't be finished"))
      .finally(() => {
        if (!cancelled) setChecking(false);
      });
    return () => {
      cancelled = true;
    };
  }, [check, run]);

  return { report, progress, checking, error, again: () => setRun((n) => n + 1) };
}

// "Check again", the progress bar while checking, and what to show until a
// report is ready.
function CheckFrame<R extends { checkedAt: string }>({ check, children }: { check: ReturnType<typeof useCheck<R>>; children: (report: R) => ReactNode }) {
  const { report, progress, checking, error, again } = check;
  return (
    <>
      <div className="filter-row">
        <button className="btn-secondary" onClick={again} disabled={checking}>
          <RefreshIcon size={15} />
          {checking ? "Checking…" : "Check again"}
        </button>
        {checking ? (
          <div className="progress-block">
            <div className="progress-row">
              <div className="progress" role="progressbar" aria-label="Checking the website" aria-valuenow={progress.percent} aria-valuemin={0} aria-valuemax={100}>
                {/* Never quite empty, so it's clear something has started. */}
                <div className="progress-fill" style={{ width: `${Math.max(4, progress.percent)}%` }} />
              </div>
              <span className="progress-percent">{progress.percent}%</span>
            </div>
            <span className="meta-text">{progress.stage ?? (progress.page ? `Page ${progress.page} of ${progress.pages}` : "Loading the website")}</span>
          </div>
        ) : (
          report && <span className="meta-text">Checked {formatDateTime(report.checkedAt)}</span>
        )}
      </div>

      {error && <div className="error-banner">{error}</div>}
      {!report && !error && (
        <div className="card skeleton-list">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} height={36} />
          ))}
        </div>
      )}
      {report && children(report)}
    </>
  );
}

function Compliance() {
  return <CheckFrame check={useCheck(complianceCheck)}>{(report) => <Results report={report} />}</CheckFrame>;
}

function Seo() {
  return <CheckFrame check={useCheck(seoCheck)}>{(report) => <SeoResults report={report} />}</CheckFrame>;
}

function SeoResults({ report }: { report: SeoReport }) {
  const { problems, pages, skipped, site } = report;
  const failing = new Set<string>(problems.map((finding) => finding.rule));
  // Speed checks only count if every page was measured.
  const unmeasured = new Set<string>(report.speed.error ? ["speed", "vitals"] : []);
  const measured = SEO_CHECKS.filter((check) => !unmeasured.has(check.id));
  const passedCount = measured.filter((check) => !failing.has(check.id)).length;
  return (
    <>
      <section className="card overview">
        <p className="overview-headline">
          {problems.length > 0 ? (
            <span className={`status ${problems.some((f) => f.impact === "critical" || f.impact === "serious") ? "status-error" : "status-warning"}`}>
              <CloseIcon size={18} />
              {problems.length === 1 ? "1 thing to improve" : `${problems.length} things to improve`}
            </span>
          ) : pages.length > 0 ? (
            <span className="status status-success">
              <CheckIcon size={18} />
              Every check passed
            </span>
          ) : (
            <span className="status status-warning">No pages could be checked</span>
          )}
        </p>
        <dl className="overview-numbers">
          <div>
            <dt>Checks passed</dt>
            <dd>
              {passedCount} of {measured.length}
            </dd>
          </div>
          <div>
            <dt>Places affected</dt>
            <dd>{problems.reduce((total, finding) => total + finding.places.length, 0)}</dd>
          </div>
          <div>
            <dt>Pages checked</dt>
            <dd>{pages.length}</dd>
          </div>
        </dl>
      </section>

      <p className="edit-hint">
        Checked from each page as it's first sent, which is what search engines read first: {pages.join(", ")}. This can't tell you how you rank or how many people find
        the site; Google Search Console shows that.
      </p>

      {skipped.length > 0 && (
        <div className="error-banner">
          Not checked: {skipped.map(({ page, reason }) => `${page} (${reason})`).join(", ")}
        </div>
      )}

      {problems.length > 0 && <FindingList title="To improve" findings={problems} site={site} />}
      <SpeedTable speed={report.speed} />
      <SeoChecks failing={failing} unmeasured={unmeasured} />
    </>
  );
}

// Every SEO check, passed or not, with why it matters.
const scoreTone = (score: number) => (score >= 90 ? "success" : score >= 50 ? "warning" : "error");

// Each page's speed from Google, phone first, since that's what Google ranks by.
function SpeedTable({ speed }: { speed: SeoReport["speed"] }) {
  const paths = [...new Set(speed.results.map((r) => r.path))];
  const find = (path: string, strategy: PageSpeed["strategy"]) => speed.results.find((r) => r.path === path && r.strategy === strategy);
  const score = (result?: PageSpeed) => (result ? <span className={`status status-${scoreTone(result.score)}`}>{result.score}</span> : <span className="meta-text">Not measured</span>);
  return (
    <section className="check-list">
      <h2 className="card-title">Page speed</h2>
      <p className="edit-hint">Measured by Google PageSpeed Insights, out of 100. The times are on a phone, which is what Google ranks by.</p>
      {speed.error && <div className="info-banner">{speed.error}</div>}
      {paths.length > 0 && (
        <div className="card card-flush">
          <table className="log-table">
            <thead>
              <tr>
                <th scope="col">Page</th>
                <th scope="col">Phone</th>
                <th scope="col">Computer</th>
                <th scope="col">Main content shows</th>
                <th scope="col">Layout shift</th>
                <th scope="col">Blocked</th>
              </tr>
            </thead>
            <tbody>
              {paths.map((path) => {
                const phone = find(path, "mobile");
                return (
                  <tr key={path}>
                    <td className="log-action rule-name">
                      <span className="log-action-name">{path === "/" ? "Home page" : path}</span>
                    </td>
                    <td data-label="Phone">{score(phone)}</td>
                    <td data-label="Computer">{score(find(path, "desktop"))}</td>
                    <td data-label="Main content shows">{phone?.metrics.lcp.display ?? "–"}</td>
                    <td data-label="Layout shift">{phone?.metrics.cls.display ?? "–"}</td>
                    <td data-label="Blocked">{phone?.metrics.tbt.display ?? "–"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function SeoChecks({ failing, unmeasured }: { failing: Set<string>; unmeasured: Set<string> }) {
  return (
    <section className="check-list">
      <h2 className="card-title">Every check</h2>
      <div className="card card-flush">
        <table className="log-table">
          <thead>
            <tr>
              <th scope="col">Check</th>
              <th scope="col">Result</th>
              <th scope="col">For</th>
              <th scope="col">Why it matters</th>
            </tr>
          </thead>
          <tbody>
            {SEO_CHECKS.map((check) => (
              <tr key={check.id}>
                <td className="log-action rule-name">
                  <span className="log-action-name">{check.name}</span>
                </td>
                <td className="log-result">
                  {failing.has(check.id) ? (
                    <span className="status status-warning">To improve</span>
                  ) : unmeasured.has(check.id) ? (
                    <span className="status">Not measured</span>
                  ) : (
                    <span className="status status-success">Passed</span>
                  )}
                </td>
                <td data-label="For">{check.scope}</td>
                <td data-label="Why it matters" className="log-message">
                  {check.why}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Results({ report }: { report: Report }) {
  const { problems, unsure, pages, skipped, site } = report;
  return (
    <>
      <section className="card overview">
        <p className="overview-headline">
          {problems.length > 0 ? (
            <span className="status status-error">
              <CloseIcon size={18} />
              {problems.length === 1 ? "1 problem to fix" : `${problems.length} problems to fix`}
            </span>
          ) : pages.length > 0 ? (
            <span className="status status-success">
              <CheckIcon size={18} />
              The scan found no problems
            </span>
          ) : (
            <span className="status status-warning">No pages could be checked</span>
          )}
        </p>
        <dl className="overview-numbers">
          <div>
            <dt>Places affected</dt>
            <dd>{problems.reduce((total, finding) => total + finding.places.length, 0)}</dd>
          </div>
          <div>
            <dt>Needs a look</dt>
            <dd>{unsure.length}</dd>
          </div>
          <div>
            <dt>Pages checked</dt>
            <dd>{pages.length}</dd>
          </div>
        </dl>
      </section>

      <p className="edit-hint">
        Checked at computer and phone size: {pages.join(", ")}. The scan sees each page as it first opens, so menus, pop-ups and form errors need checking by hand. A clean scan
        alone doesn't mean the site is compliant.
      </p>

      {skipped.length > 0 && (
        <div className="error-banner">
          Not checked: {skipped.map(({ page, reason }) => `${page} (${reason})`).join(", ")}
        </div>
      )}

      {problems.length > 0 && <FindingList title="Problems to fix" findings={problems} site={site} />}
      {unsure.length > 0 && (
        <FindingList title="Needs a look" hint="The scan couldn't decide these, often because text sits on an image or gradient." findings={unsure} site={site} unsure />
      )}
      <Rules report={report} />
    </>
  );
}

function FindingList({ title, hint, findings, site, unsure }: { title: string; hint?: string; findings: Finding[]; site: string; unsure?: boolean }) {
  return (
    <section className="check-list">
      <h2 className="card-title">{title}</h2>
      {hint && <p className="edit-hint">{hint}</p>}
      {findings.map((finding) => (
        <FindingCard key={finding.rule} finding={finding} site={site} unsure={unsure} />
      ))}
    </section>
  );
}

const IMPACT_LABELS = { critical: "Critical", serious: "Serious", moderate: "Moderate", minor: "Minor" };

function FindingCard({ finding, site, unsure }: { finding: Finding; site: string; unsure?: boolean }) {
  const { places } = finding;
  const count = (n: number) => (n === 1 ? "1 place" : `${n} places`);
  // Places with the same fix together, most common first.
  const groups = [...new Set(places.map((place) => place.fix))]
    .map((fix) => [fix, places.filter((place) => place.fix === fix)] as const)
    .sort((a, b) => b[1].length - a[1].length);
  const tone = unsure ? "warning" : finding.impact === "critical" || finding.impact === "serious" ? "error" : "warning";

  return (
    <details className="card check-item">
      <summary>
        <span className="check-title">{finding.title}</span>
        <span className="check-facts">
          <span className={`status status-${tone}`}>{unsure ? "Needs a look" : IMPACT_LABELS[finding.impact]}</span>
          <span className="meta-text">
            {count(places.length)}
            {finding.criteria.length > 0 && ` · ${finding.criteria.map(criterionName).join(", ")}`}
          </span>
        </span>
      </summary>
      <ul className="check-places">
        {groups.map(([fix, group]) => (
          <li key={fix}>
            <p className="check-fix">{fix}</p>
            <details>
              <summary>{count(group.length)}</summary>
              <ul>
                {group.map((place) => (
                  <li key={`${place.page} ${place.selector}`}>
                    <a href={/^https?:/.test(place.page) ? place.page : site + place.page} target="_blank" rel="noreferrer">
                      {place.page === "/" ? "Home page" : place.page}
                    </a>
                    {place.sizes.length === 1 && <span className="meta-text"> {place.sizes[0]} size only</span>}
                    {place.html && <code>{place.html}</code>}
                  </li>
                ))}
              </ul>
            </details>
          </li>
        ))}
      </ul>
      <a href={finding.moreUrl} target="_blank" rel="noreferrer">
        How to fix this
      </a>
    </details>
  );
}

function criterionName(id: string): string {
  const criterion = CRITERIA.find((c) => c.id === id);
  return criterion ? `${id} ${criterion.name}` : id;
}

type RuleResult = "problem" | "unsure" | "clear" | "hand";

const RESULTS: Record<RuleResult, { label: string; tone?: string }> = {
  problem: { label: "Problem found", tone: "error" },
  unsure: { label: "Needs a look", tone: "warning" },
  clear: { label: "Scan found nothing", tone: "success" },
  hand: { label: "Check by hand" },
};

// All of WCAG, with what the scan can say about each rule.
function Rules({ report }: { report: Report }) {
  const [show, setShow] = useState<RuleResult | "all">("all");
  const has = (findings: Finding[], id: string) => findings.some((finding) => finding.criteria.includes(id));
  const rules = CRITERIA.map((criterion) => {
    const { id } = criterion;
    const result: RuleResult = has(report.problems, id) ? "problem" : has(report.unsure, id) ? "unsure" : report.passed.includes(id) ? "clear" : "hand";
    return { ...criterion, result };
  });
  const options = (Object.keys(RESULTS) as RuleResult[]).map((value) => ({
    value,
    label: RESULTS[value].label,
    count: rules.filter((rule) => rule.result === value).length,
  }));

  return (
    <section className="check-list">
      <h2 className="card-title">Every rule</h2>
      <p className="edit-hint">The question is what to check yourself. It's worth asking even where the scan found nothing.</p>
      <Segmented<RuleResult | "all">
        label="Which rules"
        options={[{ value: "all", label: "All", count: rules.length }, ...options.filter((option) => option.count > 0)]}
        value={show}
        onChange={setShow}
      />
      <div className="card card-flush">
        <table className="log-table">
          <thead>
            <tr>
              <th scope="col">Rule</th>
              <th scope="col">Result</th>
              <th scope="col">Level</th>
              <th scope="col">What to check</th>
            </tr>
          </thead>
          <tbody>
            {rules
              .filter((rule) => show === "all" || rule.result === show)
              .map((rule) => (
                <tr key={rule.id}>
                  <td className="log-action rule-name">
                    <span className="log-action-name">
                      <span className="method">{rule.id}</span> {rule.name}
                    </span>
                  </td>
                  <td className="log-result">
                    <span className={`status${RESULTS[rule.result].tone ? ` status-${RESULTS[rule.result].tone}` : ""}`}>{RESULTS[rule.result].label}</span>
                  </td>
                  <td data-label="Level">{rule.level}</td>
                  <td data-label="What to check" className="log-message">
                    {rule.ask}
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
