// What the SEO check on Website looks at (utils/checkSeo.ts), in the order it's
// listed. `why` says what goes wrong without it.
export type SeoCheckId =
  | "title" | "title-length" | "title-unique" | "description" | "description-length" | "description-unique" | "h1" | "canonical" | "noindex"
  | "viewport" | "lang" | "preview" | "twitter-card" | "image-alt" | "broken-links" | "script-drawn" | "structured-data" | "favicon"
  | "robots" | "sitemap" | "sitemap-urls" | "sitemap-complete" | "redirects" | "speed" | "vitals";

export interface SeoCheck {
  id: SeoCheckId;
  name: string;
  scope: "Each page" | "Whole site";
  why: string;
  moreUrl: string;
}

const GOOGLE = "https://developers.google.com/search/docs";

export const SEO_CHECKS: SeoCheck[] = [
  { id: "noindex", name: "Not hidden from Google", scope: "Each page", why: "A page marked noindex never shows up in search.", moreUrl: `${GOOGLE}/crawling-indexing/block-indexing` },
  { id: "title", name: "Page title", scope: "Each page", why: "The title is the blue link in Google's results and the name on the browser tab.", moreUrl: `${GOOGLE}/appearance/title-link` },
  { id: "title-length", name: "Title length", scope: "Each page", why: "Google shows about 60 characters, so a longer title gets cut off.", moreUrl: `${GOOGLE}/appearance/title-link` },
  { id: "title-unique", name: "Different title on each page", scope: "Each page", why: "Pages with the same title look like the same page in results.", moreUrl: `${GOOGLE}/appearance/title-link` },
  { id: "description", name: "Description", scope: "Each page", why: "The short summary under the title in Google. Without one, Google picks some text itself.", moreUrl: `${GOOGLE}/appearance/snippet` },
  { id: "description-length", name: "Description length", scope: "Each page", why: "Between 50 and 160 characters fits in the results without being cut off.", moreUrl: `${GOOGLE}/appearance/snippet` },
  { id: "description-unique", name: "Different description on each page", scope: "Each page", why: "Each page should say what's on that page.", moreUrl: `${GOOGLE}/appearance/snippet` },
  { id: "h1", name: "One main heading", scope: "Each page", why: "One main heading (h1) tells search engines what the page is about.", moreUrl: `${GOOGLE}/fundamentals/seo-starter-guide` },
  { id: "canonical", name: "Main address", scope: "Each page", why: "Says which address is the real one, so other spellings aren't counted as copies.", moreUrl: `${GOOGLE}/crawling-indexing/consolidate-duplicate-urls` },
  { id: "viewport", name: "Fits phone screens", scope: "Each page", why: "Google ranks pages by how they work on phones.", moreUrl: `${GOOGLE}/crawling-indexing/mobile/mobile-sites-mobile-first-indexing` },
  { id: "lang", name: "Language set", scope: "Each page", why: "Tells search engines which language the page is in, so it's shown to the right people.", moreUrl: "https://developer.mozilla.org/en-US/docs/Web/HTML/Global_attributes/lang" },
  { id: "preview", name: "Link preview", scope: "Each page", why: "The title, text and picture shown when the page is shared in a message or on social media (og: tags).", moreUrl: "https://ogp.me/" },
  { id: "twitter-card", name: "Preview on X", scope: "Each page", why: "Without twitter:card, links shared on X show as plain text.", moreUrl: "https://developer.x.com/en/docs/x-for-websites/cards/overview/abouts-cards" },
  { id: "image-alt", name: "Picture descriptions", scope: "Each page", why: "Image search reads the description (alt) to know what a picture shows.", moreUrl: `${GOOGLE}/appearance/google-images` },
  { id: "broken-links", name: "No broken links", scope: "Each page", why: "Links to pages that don't work waste visitors' and search engines' time.", moreUrl: `${GOOGLE}/crawling-indexing/links-crawlable` },
  { id: "script-drawn", name: "Text in the page itself", scope: "Each page", why: "Google can read text that scripts draw, but later and not always. Link previews can't.", moreUrl: `${GOOGLE}/crawling-indexing/javascript/javascript-seo-basics` },
  { id: "speed", name: "Loads quickly", scope: "Each page", why: "Google ranks faster pages higher, and people leave slow ones. 90 or more out of 100 is good.", moreUrl: "https://developer.chrome.com/docs/lighthouse/performance/performance-scoring" },
  { id: "vitals", name: "Core Web Vitals", scope: "Each page", why: "Google's three measures of how a page feels: main content shows within 2.5 seconds, nothing jumps around, and it answers taps quickly.", moreUrl: "https://web.dev/articles/vitals" },
  { id: "structured-data", name: "Business details", scope: "Whole site", why: "Lets Google show LumoraClear's name, logo and site correctly (Organization structured data).", moreUrl: `${GOOGLE}/appearance/structured-data/organization` },
  { id: "favicon", name: "Site icon", scope: "Whole site", why: "The small logo Google shows next to the site's name in results.", moreUrl: `${GOOGLE}/appearance/favicon-in-search` },
  { id: "robots", name: "robots.txt", scope: "Whole site", why: "Tells search engines what they may read and where the sitemap is.", moreUrl: `${GOOGLE}/crawling-indexing/robots/intro` },
  { id: "sitemap", name: "Sitemap", scope: "Whole site", why: "A list of every page, so search engines find them all quickly.", moreUrl: `${GOOGLE}/crawling-indexing/sitemaps/overview` },
  { id: "sitemap-urls", name: "Sitemap addresses work", scope: "Whole site", why: "Every address in the sitemap should open the page directly, without an error or redirect.", moreUrl: `${GOOGLE}/crawling-indexing/sitemaps/build-sitemap` },
  { id: "sitemap-complete", name: "Every page in the sitemap", scope: "Whole site", why: "Pages missing from the sitemap are found later, or not at all.", moreUrl: `${GOOGLE}/crawling-indexing/sitemaps/build-sitemap` },
  { id: "redirects", name: "One address for the site", scope: "Whole site", why: "lumoraclear.com and http:// should all lead to the same address, so search engines see one site.", moreUrl: `${GOOGLE}/crawling-indexing/301-redirects` },
];
