import { useEffect, useState } from "react";
import { api, ApiError, type CommitUpdate, type RepoOption, type UpdatesResponse } from "../api/client";
import { Skeleton } from "../components/Skeleton";
import { Pager } from "../components/Pager";

const PER_PAGE = 20;

function formatDate(value: string): string {
  return new Date(value).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

export function Updates() {
  const [repos, setRepos] = useState<RepoOption[] | null>(null);
  const [selectedRepo, setSelectedRepo] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [updates, setUpdates] = useState<UpdatesResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .getRepos()
      .then((res) => {
        setRepos(res);
        setSelectedRepo(res[0]?.key ?? null);
      })
      .catch((err) => setError(err instanceof ApiError ? err.message : "Failed to load repo list"));
  }, []);

  function selectRepo(key: string) {
    if (key === selectedRepo) return;
    setSelectedRepo(key);
    setPage(1);
    setUpdates(null); // don't show the other repo's commits under this tab
  }

  useEffect(() => {
    if (!selectedRepo) return;
    // Ignore responses for a repo/page the user has already moved past.
    let cancelled = false;
    setLoading(true);
    setError(null);
    api
      .getUpdates(selectedRepo, page, PER_PAGE)
      .then((res) => {
        if (cancelled) return;
        setUpdates(res);
        // Warm the next page, plus page 1 of the other repos so tab switches are instant.
        if (res.hasMore) api.prefetchUpdates(selectedRepo, page + 1, PER_PAGE);
        repos?.forEach((r) => r.key !== selectedRepo && api.prefetchUpdates(r.key, 1, PER_PAGE));
      })
      .catch((err) => !cancelled && setError(err instanceof ApiError ? err.message : "Failed to load updates"))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [selectedRepo, page, repos]);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <div className="toolbar-row">
        <div>
          <h1 className="page-title">Updates</h1>
          <p className="meta-text">Recent commits to main.</p>
        </div>

        {repos && repos.length > 0 && (
          <div className="pill-row">
            {repos.map((repo) => (
              <button key={repo.key} className={`pill${selectedRepo === repo.key ? " active" : ""}`} onClick={() => selectRepo(repo.key)}>
                {repo.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {error && <div className="error-banner">{error}</div>}

      {loading && !updates && (
        <section className="card">
          <div className="update-list">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="update-entry">
                <Skeleton width={36} height={36} style={{ borderRadius: 50, flexShrink: 0 }} />
                <div className="update-body">
                  <Skeleton height={14} width="70%" />
                  <Skeleton height={12} width="40%" />
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {updates && (
        <section className={`card${loading ? " is-loading" : ""}`} aria-busy={loading}>
          <div className="toolbar-row" style={{ marginBottom: 8 }}>
            <div className="card-title" style={{ margin: 0 }}>
              Commits
            </div>
            <Pager
              offset={(page - 1) * PER_PAGE}
              limit={PER_PAGE}
              hasMore={updates.hasMore}
              onOffsetChange={(o) => setPage(Math.floor(o / PER_PAGE) + 1)}
              disabled={loading}
            />
          </div>
          <div className="update-list">
            {updates.commits.map((commit) => (
              <UpdateEntry key={commit.sha} commit={commit} />
            ))}
            {updates.commits.length === 0 && <div className="meta-text">No commits found.</div>}
          </div>
        </section>
      )}
    </div>
  );
}

function UpdateEntry({ commit }: { commit: CommitUpdate }) {
  const [firstLine, ...rest] = commit.message.split("\n");
  const restText = rest.join("\n").trim();

  return (
    <div className="update-entry">
      {commit.avatar ? <img src={commit.avatar} alt="" className="update-avatar" /> : <div className="update-avatar update-avatar-placeholder" aria-hidden="true" />}

      <div className="update-body">
        <div className="update-header">
          <span className="update-message">{firstLine}</span>
          <a href={commit.url} target="_blank" rel="noreferrer" className="update-sha">
            {commit.shortSha}
          </a>
        </div>
        {restText && <div className="meta-text update-detail">{restText}</div>}
        <div className="log-meta">
          {commit.username !== "Unknown" ? `@${commit.username}` : commit.author} • {formatDate(commit.date)}
        </div>
      </div>
    </div>
  );
}
