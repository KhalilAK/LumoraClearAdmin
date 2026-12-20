import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ApiError } from "../api/client";
import { CommitFeed } from "../components/CommitFeed";
import { CheckIcon, CloseIcon, RefreshIcon } from "../components/Icons";
import { Segmented } from "../components/Segmented";
import { Skeleton } from "../components/Skeleton";
import { CRITERIA } from "../config/wcag";
import { checkWebsite, type Finding, type Progress, type Report } from "../utils/checkWebsite";
import { formatDateTime } from "../utils/format";

type Tab = "updates" | "compliance";

const TABS: { value: Tab; label: string }[] = [
  { value: "updates", label: "Updates" },
  { value: "compliance", label: "Compliance" },
];

// The open tab lives in the address: /website?tab=compliance
export function Website() {
  const [params, setParams] = useSearchParams();
  const tab: Tab = params.get("tab") === "compliance" ? "compliance" : "updates";

  return (
    <div className="page-stack">
      <div className="toolbar-row">
        <div>
          <h1 className="page-title">Website</h1>
          <p className="page-subtitle">
            {tab === "updates" ? "Changes to lumoraclear.com, newest first." : "How lumoraclear.com measures up to WCAG 2.2, levels A and AA."}
          </p>
        </div>
        <Segmented label="Website view" options={TABS} value={tab} onChange={(next) => setParams(next === "compliance" ? { tab: next } : {})} />
      </div>

      {tab === "updates" ? <CommitFeed repoKey="website" /> : <Compliance />}
    </div>
  );
}

// Kept while other pages are open, so coming back doesn't start over.
let lastReport: Report | null = null;
let running: Promise<Report> | null = null;
const NOT_STARTED: Progress = { percent: 0, page: 0, pages: 0 };
let runningProgress = NOT_STARTED;
let showProgress: (progress: Progress) => void = () => {}; // set by whichever Compliance is open

function Compliance() {
  const [report, setReport] = useState(lastReport);
  const [progress, setProgress] = useState(NOT_STARTED);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [run, setRun] = useState(0); // goes up for each "Check again"

  useEffect(() => {
    if (lastReport && run === 0 && !running) return;
    let cancelled = false;
    setChecking(true);
    if (!running) runningProgress = NOT_STARTED;
    setProgress(runningProgress);
    setError(null);
    showProgress = setProgress;
    running ??= checkWebsite((value) => showProgress((runningProgress = value))).finally(() => (running = null));
    running
      .then((result) => {
        lastReport = result;
        if (!cancelled) setReport(result);
      })
      .catch((err) => !cancelled && setError(err instanceof ApiError ? err.message : "The check couldn't be finished"))
      .finally(() => {
        if (!cancelled) setChecking(false);
      });
    return () => {
      cancelled = true;
    };
  }, [run]);

  return (
    <>
      <div className="filter-row">
        <button className="btn-secondary" onClick={() => setRun((n) => n + 1)} disabled={checking}>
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
            <span className="meta-text">{progress.page ? `Page ${progress.page} of ${progress.pages}` : "Loading the website"}</span>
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
      {report && <Results report={report} />}
    </>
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
            {count(places.length)} · {finding.criteria.map(criterionName).join(", ")}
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
                    <a href={site + place.page} target="_blank" rel="noreferrer">
                      {place.page === "/" ? "Home page" : place.page}
                    </a>
                    {place.sizes.length === 1 && <span className="meta-text"> {place.sizes[0]} size only</span>}
                    <code>{place.html}</code>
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
