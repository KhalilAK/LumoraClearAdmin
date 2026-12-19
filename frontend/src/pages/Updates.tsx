import { useEffect, useState } from "react";
import { api, ApiError, type CommitUpdate, type RepoOption } from "../api/client";
import { Skeleton } from "../components/Skeleton";
import { ListFooter } from "../components/ListFooter";
import { SearchBox } from "../components/SearchBox";
import { Segmented } from "../components/Segmented";
import { formatDateTime, formatTime, groupByDay } from "../utils/format";
import { useInfiniteList } from "../utils/useInfiniteList";

export function Updates() {
  const [repos, setRepos] = useState<RepoOption[] | null>(null);
  const [selectedRepo, setSelectedRepo] = useState<string | null>(null);
  const [branches, setBranches] = useState<string[]>([]);
  const [branch, setBranch] = useState(""); // "" = all branches
  const [search, setSearch] = useState("");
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
    setBranches([]);
    setBranch("");
    setSearch("");
  }

  useEffect(() => {
    if (!selectedRepo) return;
    let cancelled = false;
    api
      .getBranches(selectedRepo)
      .then((res) => !cancelled && setBranches(res))
      .catch(() => {}); // the commit list reports the same failure
    return () => {
      cancelled = true;
    };
  }, [selectedRepo]);

  const list = useInfiniteList<CommitUpdate>(
    selectedRepo && JSON.stringify([selectedRepo, branch, search]),
    async (offset, limit) => {
      const page = Math.floor(offset / limit) + 1;
      const res = await api.getUpdates(selectedRepo!, branch, search, page, limit);
      // Warm the next batch so scrolling doesn't have to wait for it.
      if (res.hasMore) api.prefetchUpdates(selectedRepo!, branch, search, page + 1, limit);
      return { rows: res.commits, hasMore: res.hasMore };
    },
    (commit) => commit.sha
  );
  const failure = error ?? (list.rows ? null : list.error);

  return (
    <div className="page-stack">
      <div className="toolbar-row">
        <div>
          <h1 className="page-title">Updates</h1>
          <p className="page-subtitle">{branch ? `Commits on ${branch}, newest first.` : "Commits on every branch, newest first."}</p>
        </div>

        {repos && repos.length > 0 && (
          <div className="db-actions">
            <select
              className="text-input branch-select"
              aria-label="Branch"
              value={branch}
              onChange={(e) => setBranch(e.target.value)}
            >
              <option value="">All branches</option>
              {branches.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
            <Segmented
              label="Repository"
              options={repos.map((repo) => ({ value: repo.key, label: repo.label }))}
              value={selectedRepo}
              onChange={selectRepo}
            />
          </div>
        )}
      </div>

      {selectedRepo && (
        <SearchBox key={selectedRepo} label="Search commits" hint="message, author or ID" onSearch={setSearch} />
      )}

      {failure && <div className="error-banner">{failure}</div>}

      {!list.rows && !failure && (
        <section className="card card-flush">
          <div className="update-list">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="update-entry">
                <Skeleton width={32} height={32} style={{ borderRadius: 50 }} />
                <div className="update-body">
                  <Skeleton height={14} width="70%" />
                  <Skeleton height={12} width="40%" />
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {list.rows && (
        <section className="card card-flush" aria-busy={list.loading}>
          {list.rows.length === 0 && <p className="empty-state">{search ? `Nothing matches "${search}".` : "No commits found."}</p>}
          {groupByDay(list.rows, (commit) => commit.date).map((group) => (
            <div key={group.items[0].sha}>
              <h2 className="day-heading">{group.day}</h2>
              <div className="update-list">
                {group.items.map((commit) => (
                  <UpdateEntry key={commit.sha} commit={commit} />
                ))}
              </div>
            </div>
          ))}
          <ListFooter list={list} />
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
        <span className="update-message">{firstLine}</span>
        {restText && <div className="update-detail">{restText}</div>}
        {commit.unmergedBranches?.map((name) => (
          <span key={name} className="branch-tag">
            {name}, not in main
          </span>
        ))}
        <span className="meta-text">{commit.username !== "Unknown" ? `@${commit.username}` : commit.author}</span>
      </div>

      <div className="update-side">
        <time dateTime={commit.date} title={formatDateTime(commit.date)}>
          {formatTime(commit.date)}
        </time>
        <a href={commit.url} target="_blank" rel="noreferrer" className="update-sha" aria-label={`View commit ${commit.shortSha} on GitHub`}>
          {commit.shortSha}
        </a>
      </div>
    </div>
  );
}
