import type { AxeResults, NodeResult, Result, RunOptions } from "axe-core";
import { api } from "../api/client";

// Every level A and AA rule, WCAG 2.0 up to 2.2. One 2.2 rule is off in
// axe-core unless it's asked for.
const OPTIONS: RunOptions = {
  runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22a", "wcag22aa"],
  rules: { "target-size": { enabled: true } },
  iframes: false,
};

const SIZES = [
  { name: "computer", width: 1280, height: 800 },
  { name: "phone", width: 375, height: 812 },
];
const PAGE_TIMEOUT_MS = 30_000;

// One element with the problem.
export interface Place {
  page: string;
  selector: string;
  html: string;
  fix: string;
  sizes: string[]; // screen sizes it happens on
}

export interface Finding {
  rule: string;
  title: string;
  impact: "critical" | "serious" | "moderate" | "minor";
  criteria: string[]; // "1.4.3"
  moreUrl: string;
  places: Place[];
}

export interface Report {
  checkedAt: string;
  site: string;
  pages: string[]; // checked on every size
  skipped: { page: string; reason: string }[];
  problems: Finding[]; // certain
  unsure: Finding[]; // needs a person to look
  passed: string[]; // criteria where something was checked
}

const IMPACTS = ["critical", "serious", "moderate", "minor"] as const;

// "wcag1410" -> "1.4.10"
const criteriaOf = (result: Result) =>
  result.tags.flatMap((tag) => {
    const match = /^wcag(\d)(\d)(\d+)$/.exec(tag);
    return match ? [match.slice(1).join(".")] : [];
  });

// Runs inside the frame, before the page's own scripts. A sandboxed page has no
// address of its own, so the site's framework (Next.js) is given the real one
// to work with; without this it stops, and pages like the sign-up form, which
// scripts draw, stay empty.
function pretendAddress(address: string) {
  const RealURL = window.URL;
  window.URL = class extends RealURL {
    constructor(url: string | URL, base?: string | URL) {
      const missing = base === undefined || /^(null|about:)/.test(String(base));
      super(String(url) === "about:srcdoc" ? address : url, missing ? address : base);
    }
  };
  history.pushState = history.replaceState = () => {};
}

// Runs inside the frame: waits for the page to finish drawing, then checks it.
async function checkInside(options: RunOptions) {
  const send = (message: object) => parent.postMessage(message, "*");
  try {
    await document.fonts.ready;
    await new Promise<void>((resolve) => {
      let timer = setTimeout(resolve, 300);
      const observer = new MutationObserver(() => {
        clearTimeout(timer);
        timer = setTimeout(resolve, 300);
      });
      observer.observe(document.body, { childList: true, subtree: true });
      setTimeout(resolve, 5000); // a page that never stops changing
    });
    const text = document.body.innerText.trim();
    if (text.length < 20) return send({ error: "it came up empty" });
    if (text.startsWith("Application error")) return send({ error: "its scripts stopped with an error" });
    send({ results: await (window as unknown as { axe: typeof import("axe-core") }).axe.run(document, options) });
  } catch (err) {
    send({ error: String(err) });
  }
}

// The page with the checker added. Animations are off, so text is checked as
// it ends up and not halfway through fading in.
function prepare(html: string, url: string, axeSource: string): string {
  const doc = new DOMParser().parseFromString(html, "text/html");
  doc.querySelectorAll("base, meta[http-equiv]").forEach((el) => el.remove());
  const add = (tag: "base" | "style" | "script", fill: (el: HTMLElement) => void) => {
    const el = doc.createElement(tag);
    fill(el);
    return el;
  };
  doc.head.prepend(
    add("base", (el) => el.setAttribute("href", url)),
    add("style", (el) => (el.textContent = "*, *::before, *::after { animation: none !important; transition: none !important; }")),
    add("script", (el) => (el.textContent = `(${pretendAddress})(${JSON.stringify(url)})`)),
    add("script", (el) => (el.textContent = `${axeSource}\naddEventListener("load", () => (${checkInside})(${JSON.stringify(OPTIONS)}))`))
  );
  return `<!DOCTYPE html>${doc.documentElement.outerHTML}`;
}

// Opens the page out of sight at its real size and checks it there. The frame
// is sandboxed, so the page can't reach this site or its login.
function checkPage(srcdoc: string, size: { width: number; height: number }): Promise<AxeResults> {
  return new Promise((resolve, reject) => {
    const frame = document.createElement("iframe");
    frame.setAttribute("sandbox", "allow-scripts");
    frame.setAttribute("aria-hidden", "true");
    frame.tabIndex = -1;
    frame.style.cssText = `position: fixed; left: -10000px; top: 0; border: 0; width: ${size.width}px; height: ${size.height}px`;
    const finish = (done: () => void) => {
      clearTimeout(timer);
      window.removeEventListener("message", onMessage);
      frame.remove();
      done();
    };
    const onMessage = (event: MessageEvent) => {
      if (event.source !== frame.contentWindow) return;
      if (event.data?.results) finish(() => resolve(event.data.results));
      else if (event.data?.error) finish(() => reject(new Error(event.data.error)));
    };
    const timer = setTimeout(() => finish(() => reject(new Error("it took too long to check"))), PAGE_TIMEOUT_MS);
    window.addEventListener("message", onMessage);
    frame.srcdoc = srcdoc;
    document.body.append(frame);
  });
}

// What's wrong in plain words. For contrast, leaves out the font size so that
// every use of the same two colors reads the same and can be fixed together.
function fixFor(node: NodeResult): string {
  const colors = node.any.find((check) => check.id === "color-contrast")?.data;
  if (colors?.fgColor && colors.bgColor && colors.contrastRatio) {
    return `Text ${colors.fgColor} on ${colors.bgColor} has a contrast of ${colors.contrastRatio} to 1. It needs ${parseFloat(colors.expectedContrastRatio)} to 1.`;
  }
  return (node.failureSummary ?? "").replace(/^Fix (any|all) of the following:\s*/, "").replace(/\n\s+/g, "\n");
}

// The same element failing the same rule on both sizes is one place.
function collect(findings: Map<string, Finding>, results: Result[], page: string, size: string) {
  for (const result of results) {
    let finding = findings.get(result.id);
    if (!finding) {
      finding = { rule: result.id, title: result.help, impact: result.impact ?? "minor", criteria: criteriaOf(result), moreUrl: result.helpUrl, places: [] };
      findings.set(result.id, finding);
    }
    for (const node of result.nodes) {
      const selector = node.target.join(" ");
      const known = finding.places.find((place) => place.page === page && place.selector === selector);
      if (known) known.sizes.push(size);
      else finding.places.push({ page, selector, html: node.html, fix: fixFor(node), sizes: [size] });
    }
  }
}

const bySeverity = (findings: Map<string, Finding>) =>
  [...findings.values()].sort((a, b) => IMPACTS.indexOf(a.impact) - IMPACTS.indexOf(b.impact) || b.places.length - a.places.length);

export interface Progress {
  percent: number; // moves on as each page finishes at each size
  page: number; // the one being checked, from 1; 0 while the website loads
  pages: number;
  stage?: string; // shown in place of "Page 1 of 5"
}

export async function checkWebsite(onProgress: (progress: Progress) => void): Promise<Report> {
  const [{ site, pages }, { default: axeSource }] = await Promise.all([api.getWebsitePages(), import("axe-core/axe.min.js?raw")]);

  const problems = new Map<string, Finding>();
  const unsure = new Map<string, Finding>();
  const passed = new Set<string>();
  const checked: string[] = [];
  const skipped: Report["skipped"] = [];

  let done = 0;
  let current = 0;
  const step = (count: number) => {
    done += count;
    onProgress({ percent: Math.round((done / (pages.length * SIZES.length)) * 100), page: current, pages: pages.length });
  };

  for (const { path, html, error } of pages) {
    current++;
    step(0);
    if (html === undefined) {
      skipped.push({ page: path, reason: error ?? "it couldn't be loaded" });
      step(SIZES.length);
      continue;
    }
    try {
      const srcdoc = prepare(html, site + path, axeSource);
      const results = await Promise.all(SIZES.map((size) => checkPage(srcdoc, size).finally(() => step(1))));
      results.forEach((result, n) => {
        collect(problems, result.violations, path, SIZES[n].name);
        collect(unsure, result.incomplete, path, SIZES[n].name);
        for (const pass of result.passes) criteriaOf(pass).forEach((id) => passed.add(id));
      });
      checked.push(path);
    } catch (err) {
      skipped.push({ page: path, reason: err instanceof Error ? err.message : "the check failed" });
    }
  }

  return {
    checkedAt: new Date().toISOString(),
    site,
    pages: checked,
    skipped,
    problems: bySeverity(problems),
    unsure: bySeverity(unsure),
    passed: [...passed],
  };
}
