import { useEffect, useState } from "react";
import { api, type CommitUpdate } from "../api/client";
import { formatDateTime, formatTime, groupByDay } from "../utils/format";
import { useInfiniteList } from "../utils/useInfiniteList";
import { ListFooter } from "./ListFooter";
import { SearchBox } from "./SearchBox";
import { Skeleton } from "./Skeleton";

// One repo's commits, with search and a branch picker. Give it the repo as its
// `key` too, so switching repos starts over.
export function CommitFeed({ repoKey }: { repoKey: string }) {
  const [branches, setBranches] = useState<string[]>([]);
  const [branch, setBranch] = useState(""); // "" = all branches
  const [search, setSearch] = useState("");

  useEffect(() => {
    let cancelled = false;
    api
      .getBranches(repoKey)
      .then((res) => !cancelled && setBranches(res))
      .catch(() => {}); // the commit list reports the same failure
    return () => {
      cancelled = true;
    };
  }, [repoKey]);

  const list = useInfiniteList<CommitUpdate>(
    JSON.stringify([repoKey, branch, search]),
    async (offset, limit) => {
      const page = Math.floor(offset / limit) + 1;
      const res = await api.getUpdates(repoKey, branch, search, page, limit);
      // Warm the next batch so scrolling doesn't have to wait for it.
      if (res.hasMore) api.prefetchUpdates(repoKey, branch, search, page + 1, limit);
      return { rows: res.commits, hasMore: res.hasMore };
    },
    (commit) => commit.sha
  );

  return (
    <>
      <div className="filter-row">
        <SearchBox label="Search commits" hint="message, author, date or time" onSearch={setSearch} />
        <select className="text-input branch-select" aria-label="Branch" value={branch} onChange={(e) => setBranch(e.target.value)}>
          <option value="">All branches</option>
          {branches.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
      </div>

      {!list.rows && list.error && <div className="error-banner">{list.error}</div>}

      {!list.rows && !list.error && (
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
    </>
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
