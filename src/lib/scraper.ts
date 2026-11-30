import { load } from "cheerio";

const HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/117.0.0.0 Safari/537.36",
  Accept: "text/html,application/xhtml+xml",
};

export class ScrapeError extends Error {}

export function assertPublicHttpUrl(input: string): URL {
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    throw new ScrapeError("Enter a full website address, like https://example.com.");
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new ScrapeError("The address needs to start with http:// or https://.");
  }

  if (url.username || url.password) {
    throw new ScrapeError("That address can't be used.");
  }

  if (isPrivateHost(url.hostname)) {
    throw new ScrapeError("That address can't be used.");
  }

  return url;
}

export function normalizeWebsite(input: string): string {
  const trimmed = input.trim();
  const withScheme = /^[a-z]+:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  return assertPublicHttpUrl(withScheme).toString();
}

export async function fetchWebsite(url: string): Promise<{ contents: string; links: string[] }> {
  const html = await fetchHtml(url);
  return {
    contents: contentsFromHtml(html),
    links: linksFromHtml(html),
  };
}

export async function fetchWebsiteContents(url: string): Promise<string> {
  const html = await fetchHtml(url);
  return contentsFromHtml(html);
}

export async function fetchWebsiteLinks(url: string): Promise<string[]> {
  const html = await fetchHtml(url);
  return linksFromHtml(html);
}

export function contentsFromHtml(html: string): string {
  const $ = load(html);
  const title = $("title").first().text().replace(/\s+/g, " ").trim() || "No title found";

  $("script, style, noscript, img, input, svg").remove();
  $("br").replaceWith("\n");
  $("p, div, li, h1, h2, h3, h4, h5, tr, section, article").append("\n");

  const text = $("body")
    .text()
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n");

  return `${title}\n\n${text}`.slice(0, 2_000);
}

export function linksFromHtml(html: string): string[] {
  const $ = load(html);
  return $("a")
    .map((_, element) => $(element).attr("href")?.trim() ?? "")
    .get()
    .filter(Boolean);
}

async function fetchHtml(url: string): Promise<string> {
  let current = assertPublicHttpUrl(url);

  for (let hop = 0; hop < 5; hop += 1) {
    let response: Response;
    try {
      response = await fetch(current, {
        headers: HEADERS,
        redirect: "manual",
        signal: AbortSignal.timeout(12_000),
      });
    } catch {
      throw new ScrapeError(`Couldn't reach ${current.hostname}.`);
    }

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      if (!location) {
        throw new ScrapeError(`${current.hostname} redirected without a destination.`);
      }
      current = assertPublicHttpUrl(new URL(location, current).toString());
      continue;
    }

    if (!response.ok) {
      throw new ScrapeError(`${current.hostname} returned ${response.status}.`);
    }

    const html = await response.text();
    return html.slice(0, 1_500_000);
  }

  throw new ScrapeError("The site redirected too many times.");
}

function isPrivateHost(hostname: string): boolean {
  const host = hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (
    host === "localhost" ||
    host === "0.0.0.0" ||
    host === "::1" ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host === "metadata.google.internal"
  ) {
    return true;
  }

  const match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!match) return false;

  const parts = match.slice(1).map(Number);
  if (parts.some((part) => part > 255)) return true;

  const [a, b] = parts;
  if (a === 10 || a === 127 || a === 0) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  return false;
}
