import { Router } from "express";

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
