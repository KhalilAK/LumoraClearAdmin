import { Router } from "express";
import { rateLimit } from "express-rate-limit";

export const websiteRouter = Router();

const SITE = "https://www.lumoraclear.com";
const HOSTS = ["www.lumoraclear.com", "lumoraclear.com"];
const MAX_PAGES = 30;

// The path of a link to another page of the site, or null for anything else
// (other sites, files, email addresses).
function pagePath(href, from) {
  let url;
  try {
    url = new URL(href.replaceAll("&amp;", "&"), from);
  } catch {
    return null;
  }
  if (!/^https?:$/.test(url.protocol) || !HOSTS.includes(url.hostname)) return null;
  if (url.pathname.startsWith("/_next/") || /\.[a-z0-9]+$/i.test(url.pathname)) return null;
  return url.pathname.replace(/\/+$/, "") || "/";
}

async function fetchPage(path) {
  const response = await fetch(SITE + path, { signal: AbortSignal.timeout(15_000) });
  if (!HOSTS.includes(new URL(response.url).hostname)) throw new Error("it sends visitors to another site");
  if (!response.ok) throw new Error(`it answered with ${response.status}`);
  return response.text();
}

// Every page that can be reached by following links from the home page, with
// its HTML. The browser checks them for accessibility (utils/checkWebsite.ts):
// other sites' pages can't be read from there directly.
websiteRouter.get("/pages", async (req, res) => {
  const found = new Set(["/"]);
  const pages = [];
  let next = ["/"];
  while (next.length > 0) {
    const batch = await Promise.all(
      next.map(async (path) => {
        try {
          return { path, html: await fetchPage(path) };
        } catch (err) {
          console.error(`[website] failed to load ${path}:`, err.message);
          return { path, error: err.name === "TimeoutError" ? "it took too long to answer" : err.message };
        }
      })
    );
    pages.push(...batch);
    next = [];
    for (const { path, html } of batch) {
      for (const [, href] of (html ?? "").matchAll(/<a\b[^>]*?\shref="([^"]*)"/gi)) {
        const link = pagePath(href, SITE + path);
        if (link === null || found.has(link) || found.size >= MAX_PAGES) continue;
        found.add(link);
        next.push(link);
      }
    }
  }
  if (pages[0].error) return res.status(502).json({ error: `The website couldn't be loaded: ${pages[0].error}` });
  res.json({ site: SITE, pages });
});

const MAX_SITEMAP_URLS = 200;
const MAX_URL_CHECKS = 50;

// A file from the site: its status and, when it was found, its text. A page
// that answers with HTML for robots.txt or sitemap.xml doesn't have the file.
async function readFile(url, type) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(15_000) });
    const text = (await response.text()).slice(0, 500_000);
    const found = response.ok && !/^\s*<(!doctype html|html)/i.test(text) && (type !== "xml" || /<(urlset|sitemapindex)\b/i.test(text));
    return { url, status: response.status, found, text: found ? text : null };
  } catch (err) {
    return { url, status: 0, found: false, text: null, error: err.name === "TimeoutError" ? "it took too long to answer" : "it couldn't be reached" };
  }
}

const locs = (xml) => [...xml.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/gi)].map(([, loc]) => loc.replaceAll("&amp;", "&"));

// Every address the sitemaps list, following a sitemap index one level down.
async function readSitemaps(urls) {
  const files = [];
  const pages = [];
  for (const url of urls.slice(0, 5)) {
    const file = await readFile(url, "xml");
    files.push({ url, status: file.status, found: file.found, error: file.error });
    if (!file.found) continue;
    if (/<sitemapindex\b/i.test(file.text)) {
      for (const child of locs(file.text).filter((loc) => HOSTS.includes(new URL(loc, SITE).hostname)).slice(0, 5)) {
        const inner = await readFile(child, "xml");
        files.push({ url: child, status: inner.status, found: inner.found, error: inner.error });
        if (inner.found) pages.push(...locs(inner.text));
      }
    } else pages.push(...locs(file.text));
  }
  return { files, urls: [...new Set(pages)].slice(0, MAX_SITEMAP_URLS) };
}

// Where an address ends up, one step at a time.
async function followRedirects(from) {
  let url = from;
  const steps = [];
  for (let hop = 0; hop < 6; hop++) {
    let response;
    try {
      response = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(15_000) });
    } catch {
      return { from, steps, to: null, status: 0 };
    }
    const location = response.headers.get("location");
    if (response.status < 300 || response.status >= 400 || !location) return { from, steps, to: url, status: response.status };
    url = new URL(location, url).href;
    steps.push({ status: response.status, to: url });
  }
  return { from, steps, to: null, status: 0 };
}

async function statusOf(url) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(15_000) });
    await response.body?.cancel();
    return { url, status: response.status, to: response.url };
  } catch {
    return { url, status: 0, to: null };
  }
}

// What search engines read about the whole site, for the SEO check
// (utils/checkSeo.ts): robots.txt, the sitemap, whether each address in it
// works, and where the other spellings of the address go.
websiteRouter.get("/site-files", async (req, res) => {
  const robots = await readFile(`${SITE}/robots.txt`, "text");
  const named = robots.found ? [...robots.text.matchAll(/^\s*sitemap\s*:\s*(\S+)/gim)].map(([, url]) => url).filter((url) => HOSTS.includes(new URL(url, SITE).hostname)) : [];
  const [sitemap, redirects] = await Promise.all([
    readSitemaps(named.length ? named : [`${SITE}/sitemap.xml`]),
    Promise.all(["http://lumoraclear.com/", "https://lumoraclear.com/", "http://www.lumoraclear.com/"].map(followRedirects)),
  ]);
  const ours = sitemap.urls.filter((url) => {
    try {
      return HOSTS.includes(new URL(url).hostname);
    } catch {
      return false;
    }
  });
  const checks = [];
  for (let i = 0; i < Math.min(ours.length, MAX_URL_CHECKS); i += 10) checks.push(...(await Promise.all(ours.slice(i, i + 10).map(statusOf))));
  res.json({
    site: SITE,
    robots: { status: robots.status, found: robots.found, text: robots.text, error: robots.error },
    sitemap: { ...sitemap, checked: checks },
    redirects,
  });
});

// Page speed, measured by Google PageSpeed Insights, for one page at phone or
// computer size. Google refuses requests without a key, so this needs
// PAGESPEED_API_KEY (free; see backend/.env.example). Each run of the SEO check
// asks for every page at both sizes.
const PAGESPEED = "https://www.googleapis.com/pagespeedonline/v5/runPagespeed";
const METRICS = { lcp: "largest-contentful-paint", cls: "cumulative-layout-shift", tbt: "total-blocking-time", fcp: "first-contentful-paint", si: "speed-index" };

// What would help most, biggest time saved first.
function speedFixes(audits) {
  return Object.values(audits)
    .filter((audit) => audit.score !== null && audit.score < 0.9 && !["informative", "notApplicable", "manual", "error"].includes(audit.scoreDisplayMode))
    .map((audit) => {
      const savings = audit.metricSavings ?? {};
      const ms = audit.details?.overallSavingsMs ?? Math.max(savings.LCP ?? 0, savings.FCP ?? 0, savings.TBT ?? 0);
      return { title: audit.title, detail: audit.displayValue ?? null, savingsMs: Math.round(ms), helpsLayout: (savings.CLS ?? 0) > 0 };
    })
    .filter((fix) => fix.savingsMs > 0 || fix.helpsLayout)
    .sort((a, b) => b.savingsMs - a.savingsMs)
    .slice(0, 5);
}

websiteRouter.get(
  "/speed",
  rateLimit({ windowMs: 10 * 60_000, limit: 120, standardHeaders: "draft-8", legacyHeaders: false, message: { error: "Too many speed checks. Try again in a few minutes." } }),
  async (req, res) => {
    const { path, strategy } = req.query;
    if (typeof path !== "string" || !/^\/[^\\\s]{0,200}$/.test(path) || path.startsWith("//") || !["mobile", "desktop"].includes(strategy)) {
      return res.status(400).json({ error: "Unknown page" });
    }
    const key = process.env.PAGESPEED_API_KEY?.trim();
    if (!key) return res.status(503).json({ error: "missing-key" });

    const url = new URL(path, SITE);
    const query = new URLSearchParams({ url: url.href, strategy, category: "performance", key });
    let response;
    try {
      response = await fetch(`${PAGESPEED}?${query}`, { signal: AbortSignal.timeout(90_000) });
    } catch (err) {
      return res.status(502).json({ error: err.name === "TimeoutError" ? "Google took too long to measure it" : "Google couldn't be reached" });
    }
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      const reason = body.error?.message ?? "";
      console.error(`[website] PageSpeed failed for ${path} (${strategy}): ${response.status} ${reason.replace(key, "…").slice(0, 200)}`);
      const error =
        response.status === 429 ? "Google's daily limit for speed checks has been reached. Try again tomorrow."
        : /API key|API_KEY/i.test(reason) ? "invalid-key"
        : "Google couldn't measure this page";
      return res.status(502).json({ error });
    }
    const lighthouse = body.lighthouseResult;
    const metric = (id) => ({ value: lighthouse.audits[id]?.numericValue ?? null, display: lighthouse.audits[id]?.displayValue ?? null });
    res.json({
      path,
      strategy,
      score: Math.round((lighthouse.categories.performance.score ?? 0) * 100),
      metrics: Object.fromEntries(Object.entries(METRICS).map(([name, id]) => [name, metric(id)])),
      fixes: speedFixes(lighthouse.audits),
    });
  }
);
