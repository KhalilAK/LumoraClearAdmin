import { useEffect, useState } from "react";
import { api, ApiError, type RepoOption } from "../api/client";
import { CommitFeed } from "../components/CommitFeed";
import { Segmented } from "../components/Segmented";

export function Updates() {
  const [repos, setRepos] = useState<RepoOption[]>([]);
  const [selectedRepo, setSelectedRepo] = useState<string | null>(null);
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

  return (
    <div className="page-stack">
      <div className="toolbar-row">
        <div>
          <h1 className="page-title">Updates</h1>
          <p className="page-subtitle">Changes to the app and this admin site, newest first.</p>
        </div>
        {repos.length > 0 && (
          <Segmented
            label="Repository"
            options={repos.map((repo) => ({ value: repo.key, label: repo.label }))}
            value={selectedRepo}
            onChange={setSelectedRepo}
          />
        )}
      </div>

      {error && <div className="error-banner">{error}</div>}
      {selectedRepo && <CommitFeed key={selectedRepo} repoKey={selectedRepo} />}
    </div>
  );
}
