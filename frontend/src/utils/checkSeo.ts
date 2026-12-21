import { api, ApiError, type PageSpeed } from "../api/client";
import { SEO_CHECKS, type SeoCheckId } from "../config/seo";
import type { Finding, Progress } from "./checkWebsite";

// Checks lumoraclear.com the way a search engine first reads it: the HTML each
// page is sent as (the server fetches it, see backend/src/routes/website.js),
// plus robots.txt, the sitemap and where other spellings of the address go.

export interface SeoReport {
  checkedAt: string;
  site: string;
  pages: string[];
  skipped: { page: string; reason: string }[];
  problems: Finding[];
  speed: { results: PageSpeed[]; error: string | null }; // error: why speed wasn't measured
}

const IMPACTS = ["critical", "serious", "moderate", "minor"] as const;
type Impact = (typeof IMPACTS)[number];
const HOSTS = ["www.lumoraclear.com", "lumoraclear.com"];
const TITLE_MAX = 60;
const DESCRIPTION_RANGE = [50, 160];
const short = (html: string) => (html.length > 200 ? `${html.slice(0, 200)}…` : html);

// The path of a link to one of the site's own pages, or null.
function ownPath(href: string, from: string): string | null {
  try {
    const url = new URL(href, from);
    if (!/^https?:$/.test(url.protocol) || !HOSTS.includes(url.hostname)) return null;
    if (url.pathname.startsWith("/_next/") || /\.[a-z0-9]+$/i.test(url.pathname)) return null;
    return url.pathname.replace(/\/+$/, "") || "/";
  } catch {
    return null;
  }
}

const pathOf = (url: string) => ownPath(url, "https://www.lumoraclear.com/");

export async function checkSeo(onProgress: (progress: Progress) => void): Promise<SeoReport> {
  onProgress({ percent: 0, page: 0, pages: 0 });
  const files = api.getWebsiteSiteFiles(); // in the meantime
  const { site, pages } = await api.getWebsitePages();

  const findings = new Map<SeoCheckId, Finding>();
  const add = (rule: SeoCheckId, impact: Impact, page: string, fix: string, html = "", selector = "") => {
    const check = SEO_CHECKS.find((c) => c.id === rule)!;
    let finding = findings.get(rule);
    if (!finding) findings.set(rule, (finding = { rule, title: check.name, impact, criteria: [], moreUrl: check.moreUrl, places: [] }));
    if (IMPACTS.indexOf(impact) < IMPACTS.indexOf(finding.impact)) finding.impact = impact;
    finding.places.push({ page, selector, html: short(html), fix, sizes: [] });
  };

  const failed = new Map(pages.filter((p) => p.html === undefined).map((p) => [p.path, p.error ?? "it couldn't be loaded"]));
  const titles = new Map<string, string[]>();
  const descriptions = new Map<string, string[]>();
  let hasBusiness = false;
  let homeIcon = true;
  const checked: string[] = [];

  pages.forEach(({ path, html }, i) => {
    onProgress({ percent: Math.round((i / pages.length) * 90), page: i + 1, pages: pages.length });
    if (html === undefined) return;
    checked.push(path);
    const url = site + path;
    const doc = new DOMParser().parseFromString(html, "text/html");
    const meta = (attr: "name" | "property", key: string) => doc.querySelector(`meta[${attr}="${key}" i]`)?.getAttribute("content")?.trim() ?? "";

    const robots = [meta("name", "robots"), meta("name", "googlebot")].join(",").toLowerCase();
    if (/noindex|\bnone\b/.test(robots)) add("noindex", "critical", path, "This page tells search engines not to list it. Remove noindex unless it's meant to stay out of search.");

    const titleTags = [...doc.querySelectorAll("title")];
    const title = titleTags[0]?.textContent?.trim() ?? "";
    if (!title) add("title", "critical", path, "This page has no title. Add a <title> that says what's on the page.");
    else {
      if (titleTags.length > 1) add("title", "moderate", path, `This page has ${titleTags.length} titles, so search engines may show the wrong one. Keep one.`, titleTags.map((t) => t.outerHTML).join(" "));
      if (title.length > TITLE_MAX) add("title-length", "minor", path, `The title is ${title.length} characters. Google shows about ${TITLE_MAX}, so the end gets cut off.`, title);
      else if (title.length < 10) add("title-length", "minor", path, `The title is only ${title.length} characters. Say a little more about the page.`, title);
      titles.set(title, [...(titles.get(title) ?? []), path]);
    }

    const description = meta("name", "description");
    if (!description) add("description", "serious", path, "This page has no description. Add a meta description of one or two sentences.");
    else {
      if (description.length < DESCRIPTION_RANGE[0] || description.length > DESCRIPTION_RANGE[1])
        add("description-length", "minor", path, `The description is ${description.length} characters. ${DESCRIPTION_RANGE[0]} to ${DESCRIPTION_RANGE[1]} fits best.`, description);
      descriptions.set(description, [...(descriptions.get(description) ?? []), path]);
    }

    doc.querySelectorAll("script, style, noscript, template").forEach((el) => el.remove());
    const drawnByScripts = (doc.body?.textContent ?? "").replace(/\s+/g, " ").trim().length < 100;
    if (drawnByScripts) add("script-drawn", "minor", path, "Almost no text is in the page as it's sent; scripts draw it afterwards. Render it on the server if the page should be found in search.");

    const h1s = doc.querySelectorAll("h1").length;
    if (h1s === 0 && !drawnByScripts) add("h1", "moderate", path, "This page has no main heading (h1).");
    if (h1s > 1) add("h1", "minor", path, `This page has ${h1s} main headings (h1). One is clearer.`);

    const canonical = doc.querySelector('link[rel~="canonical" i]')?.getAttribute("href");
    if (!canonical) add("canonical", "moderate", path, "No main address is set. Add a canonical link with the page's own address, like this:", `<link rel="canonical" href="${url}">`);
    else {
      let target: URL | null = null;
      try {
        target = new URL(canonical, url);
      } catch {
        // not an address
      }
      if (!target || target.origin !== new URL(site).origin || pathOf(target.href) !== path)
        add("canonical", "moderate", path, `The main address is set to ${canonical}, not this page. Search engines may list that one instead.`, canonical);
    }

    if (!doc.querySelector('meta[name="viewport" i]')) add("viewport", "serious", path, 'Add <meta name="viewport" content="width=device-width, initial-scale=1"> so the page fits phones.');
    if (!doc.documentElement.getAttribute("lang")) add("lang", "moderate", path, 'Set the language, such as <html lang="en">.');

    const missing = ["og:title", "og:description", "og:image"].filter((key) => !meta("property", key));
    if (missing.length) add("preview", "moderate", path, `Missing ${missing.join(", ")}, so shared links show ${missing.includes("og:image") ? "no picture" : "little about the page"}.`);
    const image = meta("property", "og:image");
    if (image && !/^https:\/\//.test(image)) add("preview", "minor", path, "The preview picture's address should be a full https:// address.", image);
    if (!meta("name", "twitter:card")) add("twitter-card", "minor", path, 'Add <meta name="twitter:card" content="summary_large_image">.');

    for (const img of doc.querySelectorAll("img:not([alt])")) add("image-alt", "moderate", path, "This picture has no description (alt). Use alt=\"\" if it's only decoration.", img.outerHTML, img.getAttribute("src") ?? "");

    const reported = new Set<string>();
    for (const a of doc.querySelectorAll("a[href]")) {
      const target = ownPath(a.getAttribute("href")!, url);
      if (target === null || !failed.has(target) || reported.has(target)) continue;
      reported.add(target);
      add("broken-links", "serious", path, `Links to ${target}, which doesn't work: ${failed.get(target)}.`, a.outerHTML, target);
    }

    for (const script of new DOMParser().parseFromString(html, "text/html").querySelectorAll('script[type="application/ld+json"]')) {
      try {
        const data = JSON.parse(script.textContent ?? "");
        const types = JSON.stringify(data).match(/"@type"\s*:\s*"(Organization|WebSite|Corporation|LocalBusiness|MedicalOrganization)"/g);
        if (types) hasBusiness = true;
      } catch {
        add("structured-data", "serious", path, "The business details (ld+json) aren't valid JSON, so search engines ignore them.", short(script.outerHTML));
      }
    }
    if (path === "/") homeIcon = !!doc.querySelector('link[rel~="icon" i]');
  });

  for (const [rule, values] of [["title-unique", titles], ["description-unique", descriptions]] as const)
    for (const [text, paths] of values)
      if (paths.length > 1) for (const path of paths) add(rule, "moderate", path, `The same as on ${paths.filter((p) => p !== path).join(", ")}.`, text);
  if (!hasBusiness) add("structured-data", "minor", "/", "No business details found. Add Organization structured data with the name, logo and address of the site to the home page.");
  if (!homeIcon) add("favicon", "minor", "/", 'The home page has no site icon. Add <link rel="icon" href="...">.');

  const { robots, sitemap, redirects } = await files;
  if (!robots.found) add("robots", "moderate", "/robots.txt", `There's no robots.txt (${robots.error ?? `it answers with ${robots.status}`}). Add one that allows everything and names the sitemap.`);
  else {
    const everyone = robots.text!.split(/^\s*user-agent\s*:/im).find((group) => /^\s*\*/.test(group)) ?? "";
    if (/^\s*disallow\s*:\s*\/\s*$/im.test(everyone)) add("robots", "critical", "/robots.txt", "robots.txt blocks every search engine from the whole site (Disallow: /).");
    if (!/^\s*sitemap\s*:/im.test(robots.text!)) add("robots", "minor", "/robots.txt", "robots.txt doesn't say where the sitemap is. Add a line: Sitemap: https://www.lumoraclear.com/sitemap.xml");
  }
  if (!sitemap.files.some((file) => file.found)) add("sitemap", "moderate", "/sitemap.xml", "There's no sitemap. Add sitemap.xml listing every page.");
  else {
    for (const { url, status, to } of sitemap.checked) {
      if (status !== 200) add("sitemap-urls", "serious", "/sitemap.xml", `Lists ${url}, which ${status ? `answers with ${status}` : "couldn't be reached"}.`, "", url);
      else if (to && to !== url) add("sitemap-urls", "moderate", "/sitemap.xml", `Lists ${url}, which redirects to ${to}. List the final address.`, "", url);
    }
    const listed = new Set(sitemap.urls.map(pathOf));
    for (const path of checked) if (!listed.has(path)) add("sitemap-complete", "minor", path, "This page isn't in the sitemap.");
  }
  for (const { from, to, steps } of redirects) {
    if (to !== `${site}/`) add("redirects", "serious", from, `${from} ends at ${to ?? "an error"}, not ${site}/.`, "", from);
    else if (steps.some((step) => step.status === 302 || step.status === 307)) add("redirects", "minor", from, `${from} uses a temporary redirect. A permanent one (301 or 308) tells search engines which address to keep.`, "", from);
  }

  const speed = await measureSpeed(checked, onProgress);
  for (const result of speed.results) {
    const size = result.strategy === "mobile" ? "Phone" : "Computer";
    const { lcp, cls, tbt } = result.metrics;
    if (result.score < 90) {
      const fixes = result.fixes.slice(0, 3).map((fix) => (fix.savingsMs ? `${fix.title} (about ${(fix.savingsMs / 1000).toFixed(1)} s)` : fix.title));
      add("speed", result.score < 50 ? "serious" : "moderate", result.path, `${size}: ${result.score} of 100.${fixes.length ? ` Biggest gains: ${fixes.join("; ")}.` : ""}`, "", result.strategy);
    }
    const slow = [
      lcp.value !== null && lcp.value > 2500 && `main content shows after ${lcp.display}`,
      cls.value !== null && cls.value > 0.1 && `things jump around (layout shift ${cls.display})`,
      tbt.value !== null && tbt.value > 200 && `taps wait up to ${tbt.display} while scripts run`,
    ].filter(Boolean);
    if (slow.length) add("vitals", lcp.value! > 4000 || cls.value! > 0.25 || tbt.value! > 600 ? "serious" : "moderate", result.path, `${size}: ${slow.join(", ")}.`, "", result.strategy);
  }

  onProgress({ percent: 100, page: pages.length, pages: pages.length });
  return {
    checkedAt: new Date().toISOString(),
    site,
    pages: checked,
    speed,
    skipped: [...failed].map(([page, reason]) => ({ page, reason })),
    problems: [...findings.values()].sort((a, b) => IMPACTS.indexOf(a.impact) - IMPACTS.indexOf(b.impact) || b.places.length - a.places.length),
  };
}

const SPEED_AT_ONCE = 4;
const SPEED_ERRORS: Record<string, string> = {
  "missing-key": "Speed wasn't measured: add a free PageSpeed key as PAGESPEED_API_KEY on the admin server (Render).",
  "invalid-key": "Speed wasn't measured: Google doesn't accept the PAGESPEED_API_KEY on the admin server. Check it's copied in full and the PageSpeed Insights API is turned on for it.",
};

// Every page at phone and computer size, a few at a time. Google takes 10 to 30
// seconds for each. Stops at the first answer that means none will work.
async function measureSpeed(paths: string[], onProgress: (progress: Progress) => void): Promise<SeoReport["speed"]> {
  const jobs = paths.flatMap((path) => (["mobile", "desktop"] as const).map((strategy) => ({ path, strategy })));
  const results: PageSpeed[] = [];
  const failures: string[] = [];
  let error: string | null = null;
  let done = 0;
  const show = () =>
    onProgress({ percent: 90 + Math.round((done / Math.max(1, jobs.length)) * 10), page: 0, pages: paths.length, stage: `Measuring speed with Google: ${done} of ${jobs.length}` });
  show();
  let next = 0;
  const worker = async () => {
    while (next < jobs.length && !error) {
      const { path, strategy } = jobs[next++];
      try {
        results.push(await api.getWebsiteSpeed(path, strategy));
      } catch (err) {
        const message = err instanceof ApiError ? err.message : "the speed check failed";
        if (SPEED_ERRORS[message] || /daily limit|Too many/.test(message)) error = SPEED_ERRORS[message] ?? `Speed wasn't measured: ${message}`;
        else failures.push(`${path} at ${strategy === "mobile" ? "phone" : "computer"} size (${message})`);
      }
      done++;
      show();
    }
  };
  await Promise.all(Array.from({ length: SPEED_AT_ONCE }, worker));
  if (!error && failures.length) error = `Speed wasn't measured for ${failures.join(", ")}.`;
  const order = (r: PageSpeed) => paths.indexOf(r.path) * 2 + (r.strategy === "mobile" ? 0 : 1);
  return { results: results.sort((a, b) => order(a) - order(b)), error };
}
