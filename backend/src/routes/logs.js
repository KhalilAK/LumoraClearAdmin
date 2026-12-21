import { Router } from "express";
import { supabase } from "../db.js";
import { getTableByKey } from "../schema/tables.js";
import { adminNames, nameStatus } from "../names.js";
import { isAllowedRole } from "../session.js";
import { matchesWhen } from "../when.js";
import { buildSearchFilter, matchesText, readQuery, readWhen, searchByTime } from "../search.js";

export const logsRouter = Router();

const MAX_LIMIT = 200;
const DEFAULT_LIMIT = 50;

// Read-only paginated audit_logs, newest first. Optional filters: failed=true,
// admin=true for what was done on this site, and q to search. Separate from the generic
// /api/tables/:key/rows browser (which orders by primary key ascending) —
// a log feed wants reverse-chronological order instead.
logsRouter.get("/", async (req, res) => {
  const limit = Math.min(MAX_LIMIT, Math.max(1, parseInt(req.query.limit, 10) || DEFAULT_LIMIT));
  const offset = Math.max(0, parseInt(req.query.offset, 10) || 0);

  const adminOnly = req.query.admin === "true";
  const start = (columns, options) => {
    let query = supabase.from("audit_logs").select(columns, options);
    if (adminOnly) query = query.like("action", "ADMIN\\_%"); // see audit.js
    return req.query.failed === "true" ? query.eq("success", false) : query;
  };
  const order = (query) => query.order("timestamp", { ascending: false }).order("id");

  const q = readQuery(req.query.q);
  const when = readWhen(req.query);
  let result;
  if (when && !when.dates) {
    result = await searchByTime({ start, columns: "*", column: "timestamp", when, order, limit, offset });
  } else {
    let query = start("*", { count: "exact" });
    // Never null for this table: it has text columns, which match any search.
    if (q) query = query.or(buildSearchFilter(getTableByKey("audit_logs").columns, q, when));
    result = await order(query).range(offset, offset + limit - 1);
  }
  const { data, error, count } = result;

  if (error) {
    console.error("[logs] failed to read audit_logs:", error.message);
    return res.status(502).json({ error: "Database query failed" });
  }

  if (!adminOnly) return res.json({ rows: data, total: count, limit, offset });

  // Who did it: an admin's name and role, such as "Sam Lee (Developer)". Names
  // need ENCRYPTION_KEY (see names.js); without it, just the role.
  const ids = [...new Set(data.map((row) => row.user_id).filter(Boolean))];
  const people = ids.length ? await supabase.from("users").select("id, role, first_name_id, last_name_id").in("id", ids) : { data: [] };
  if (people.error) console.error("[logs] failed to look up who did it:", people.error.message);
  const roles = new Map((people.data ?? []).map(({ id, role }) => [id, role]));
  const names = await adminNames(people.data ?? []);
  const who = (id) => {
    if (id === null) return "Unknown email";
    const role = roles.get(id);
    if (!isAllowedRole(role)) return roles.has(id) ? "Not an admin" : null;
    const name = names.get(id);
    if (id === req.admin.id) return name ? `${name} (you)` : "You";
    return name ? `${name} (${role})` : role;
  };
  res.json({ rows: data.map((row) => ({ ...row, who: who(row.user_id) })), total: count, limit, offset, names: nameStatus() });
});

// Some repos are private, so an unauthenticated request 404s (GitHub hides
// private repos from callers who can't prove access, rather than returning
// 403) — this is why GITHUB_API_KEY has to actually be sent, and why a new
// private repo has to be added to that token on GitHub first.
const REPOS = {
  lumoraClearApp: { owner: "KhalilAK", repo: "LumoraClearApp", label: "LumoraClearApp" },
  lumoraClearAdmin: { owner: "KhalilAK", repo: "LumoraClearAdmin", label: "LumoraClearAdmin" },
  // Shown on the Website page instead of in the Updates page's list.
  website: { owner: "KhalilAK", repo: "LumoraClear", label: "Website", ownPage: true },
};

logsRouter.get("/repos", (req, res) => {
  res.json(
    Object.entries(REPOS)
      .filter(([, { ownPage }]) => !ownPage)
      .map(([key, { label }]) => ({ key, label }))
  );
});

// GitHub responses are cached briefly per URL — commits change rarely, and
// this keeps page flips instant and well under GitHub's rate limit.
const GITHUB_TTL_MS = 60_000;
const UPDATES_MAX_PER_PAGE = 100;
const UPDATES_DEFAULT_PER_PAGE = 20;
const SEARCH_DEPTH = 1000; // how many recent commits a search looks through
const MAIN = "main";
const githubCache = new Map();

// Resolves to { data, hasMore }. Concurrent calls for one URL share a request.
function github(target, path) {
  const url = `https://api.github.com/repos/${target.owner}/${target.repo}/${path}`;
  const hit = githubCache.get(url);
  if (hit && Date.now() - hit.at < GITHUB_TTL_MS) return hit.promise;

  const promise = (async () => {
    const response = await fetch(url, {
      headers: {
        Authorization: `Bearer ${process.env.GITHUB_API_KEY}`,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
      },
    });
    if (!response.ok) {
      console.error(`[logs] GitHub API failed with status ${response.status}: ${await response.text()}`);
      throw new Error(`GitHub API request failed: ${response.status} ${response.statusText}`);
    }
    // GitHub signals further pages via the Link header (rel="next").
    return { data: await response.json(), hasMore: /rel="next"/.test(response.headers.get("link") || "") };
  })();

  githubCache.set(url, { promise, at: Date.now() });
  promise.catch(() => githubCache.delete(url)); // don't cache failures
  if (githubCache.size > 200) githubCache.delete(githubCache.keys().next().value);
  return promise;
}

async function listBranches(target) {
  const { data } = await github(target, "branches?per_page=100");
  // main first, then alphabetical.
  return data.map((b) => b.name).sort((a, b) => (b === MAIN) - (a === MAIN) || a.localeCompare(b));
}

const listCommits = (target, branch, page, perPage) =>
  github(target, `commits?sha=${encodeURIComponent(branch)}&per_page=${perPage}&page=${page}`);

// The newest `count` commits on a branch (or a few more, rounded up to 100s).
async function branchHistory(target, branch, count) {
  const commits = [];
  for (let page = 1; ; page++) {
    const { data, hasMore } = await listCommits(target, branch, page, 100);
    commits.push(...data);
    if (!hasMore || commits.length >= count) return { data: commits, hasMore };
  }
}

// Commits that exist on other branches but not on main, newest first, each
// with the branches it's on. GitHub returns at most 250 per branch here.
async function unmergedCommits(target, branches) {
  const comparisons = await Promise.all(
    branches
      .filter((branch) => branch !== MAIN)
      .map(async (branch) => ({ branch, commits: (await github(target, `compare/${MAIN}...${encodeURIComponent(branch)}`)).data.commits }))
  );
  const bySha = new Map();
  for (const { branch, commits } of comparisons) {
    for (const commit of commits) {
      const entry = bySha.get(commit.sha);
      if (entry) entry.branches.push(branch);
      else bySha.set(commit.sha, { commit, branches: [branch] });
    }
  }
  return [...bySha.values()].sort((a, b) => Date.parse(b.commit.commit.author.date) - Date.parse(a.commit.commit.author.date));
}

// main's newest commits with the unmerged ones slotted in by date. main keeps
// GitHub's own order, so batches never repeat or skip a commit.
async function allBranchesHistory(target, unmerged, count) {
  const main = await branchHistory(target, MAIN, count);
  const merged = [];
  let next = 0;
  for (const commit of main.data) {
    const date = Date.parse(commit.commit.author.date);
    while (next < unmerged.length && Date.parse(unmerged[next].commit.commit.author.date) > date) merged.push(unmerged[next++].commit);
    merged.push(commit);
  }
  if (!main.hasMore) merged.push(...unmerged.slice(next).map((entry) => entry.commit));
  return { data: merged, hasMore: main.hasMore };
}

// Looks up the repo and wraps GitHub failures for both routes below.
function withRepo(handler) {
  return async (req, res) => {
    const target = Object.hasOwn(REPOS, req.params.repoKey) ? REPOS[req.params.repoKey] : null;
    if (!target) return res.status(404).json({ error: `Unknown repo "${req.params.repoKey}"` });

    if (!process.env.GITHUB_API_KEY) {
      console.warn("[logs] GITHUB_API_KEY is not set — /updates will fail.");
      return res.status(502).json({ error: "GITHUB_API_KEY is not configured on the server" });
    }

    try {
      await handler(target, req, res);
    } catch (err) {
      console.error("[logs] failed to fetch GitHub updates:", err.message);
      res.status(502).json({ error: "Failed to fetch GitHub updates" });
    }
  };
}

logsRouter.get(
  "/updates/:repoKey/branches",
  withRepo(async (target, req, res) => res.json(await listBranches(target)))
);

// ?branch=<name> for one branch; leave it out for all of them together.
// ?q= searches messages, authors, commit ids and branch names.
logsRouter.get(
  "/updates/:repoKey",
  withRepo(async (target, req, res) => {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const perPage = Math.min(UPDATES_MAX_PER_PAGE, Math.max(1, parseInt(req.query.per_page, 10) || UPDATES_DEFAULT_PER_PAGE));

    const branches = await listBranches(target);
    const branch = req.query.branch || null;
    if (branch !== null && !branches.includes(branch)) return res.status(404).json({ error: "That branch no longer exists" });

    const unmerged = await unmergedCommits(target, branches);
    const branchesBySha = new Map(unmerged.map((entry) => [entry.commit.sha, entry.branches]));
    const q = readQuery(req.query.q);
    const when = readWhen(req.query);
    const end = page * perPage;

    const depth = q ? SEARCH_DEPTH : end;
    const history = branch ? await branchHistory(target, branch, depth) : await allBranchesHistory(target, unmerged, depth);
    const searchable = (commit) => [
      commit.commit.message,
      commit.commit.author.name,
      commit.author?.login ?? "",
      commit.sha,
      ...(branchesBySha.get(commit.sha) ?? []),
    ];
    const matches = q ? history.data.filter((commit) => searchable(commit).some((text) => matchesText(text, q)) || (when && matchesWhen(commit.commit.author.date, when))) : history.data;
    const data = matches.slice(end - perPage, end);
    const hasMore = matches.length > end || (!q && history.hasMore);

    const commits = data.map((commit) => ({
      sha: commit.sha,
      shortSha: commit.sha.substring(0, 7),
      message: commit.commit.message,
      author: commit.commit.author.name,
      username: commit.author ? commit.author.login : "Unknown",
      avatar: commit.author ? commit.author.avatar_url : null,
      date: commit.commit.author.date,
      url: commit.html_url,
      unmergedBranches: branchesBySha.get(commit.sha) ?? [], // empty once it's in main
    }));

    res.json({ commits, page, perPage, hasMore });
  })
);
