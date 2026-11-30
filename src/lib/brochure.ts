import OpenAI from "openai";

import { fetchWebsiteContents, normalizeWebsite, ScrapeError } from "@/lib/scraper";
import type { BrochureLink, Tone } from "@/lib/types";

const LINK_SYSTEM_PROMPT = `
You are provided with a list of links found on a webpage.
You are able to decide which of the links would be most relevant to include in a brochure about the company,
such as links to an About page, or a Company page, or Careers/Jobs pages.
You should respond in JSON as in this example:

{
    "links": [
        {"type": "about page", "url": "https://full.url/goes/here/about"},
        {"type": "careers page", "url": "https://another.full.url/careers"}
    ]
}
`;

const PROFESSIONAL_PROMPT = `
You are an assistant that analyzes the contents of several relevant pages from a company website
and creates a short brochure about the company for prospective customers, investors and recruits.
Respond in markdown without code blocks.
Include details of company culture, customers and careers/jobs if you have the information.
`;

const WITTY_PROMPT = `
You are an assistant that analyzes the contents of several relevant pages from a company website
and creates a short, humorous, entertaining, witty brochure about the company for prospective customers, investors and recruits.
Respond in markdown without code blocks.
Include details of company culture, customers and careers/jobs if you have the information.
`;

export function brochureSystemPrompt(tone: Tone): string {
  return tone === "witty" ? WITTY_PROMPT : PROFESSIONAL_PROMPT;
}

export function parseBrochureRequest(body: unknown): {
  companyName: string;
  url: string;
  tone: Tone;
} {
  if (!body || typeof body !== "object") {
    throw new ScrapeError("Send a company name and a website.");
  }

  const record = body as Record<string, unknown>;
  const companyName = typeof record.companyName === "string" ? record.companyName.trim() : "";
  const website = typeof record.url === "string" ? record.url.trim() : "";

  if (!companyName || companyName.length > 80) {
    throw new ScrapeError("Enter a company name, up to 80 characters.");
  }

  if (!website) {
    throw new ScrapeError("Enter the company website.");
  }

  return {
    companyName,
    url: normalizeWebsite(website),
    tone: record.tone === "witty" ? "witty" : "professional",
  };
}

export async function selectRelevantLinks(url: string, links: string[]): Promise<BrochureLink[]> {
  const listed = [...new Set(links)].slice(0, 120);
  const userPrompt = `Here is the list of links on the website ${url} -
Please decide which of these are relevant web links for a brochure about the company, 
respond with the full https URL in JSON format.
Do not include Terms of Service, Privacy, email links.

Links (some might be relative links):

${listed.join("\n")}`;

  const response = await openai().chat.completions.create({
    model: process.env.OPENAI_LINK_MODEL || "gpt-5-nano",
    messages: [
      { role: "system", content: LINK_SYSTEM_PROMPT },
      { role: "user", content: userPrompt },
    ],
    response_format: { type: "json_object" },
  });

  return resolveLinks(response.choices[0]?.message?.content ?? "{}", url);
}

export async function getBrochureUserPrompt(
  companyName: string,
  landing: string,
  links: BrochureLink[],
): Promise<string> {
  let prompt = `
You are looking at a company called: ${companyName}
Here are the contents of its landing page and other relevant pages;
use this information to build a short brochure of the company in markdown without code blocks.\n\n
## Landing Page:\n\n${landing}\n## Relevant Links:\n`;

  for (const link of links) {
    if (prompt.length >= 5_000) break;
    const page = await readPage(link.url);
    if (!page) continue;
    prompt += `\n\n### Link: ${link.type}\n${page}`;
  }

  return prompt.slice(0, 5_000);
}

export function openai(): OpenAI {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    throw new ScrapeError("Add OPENAI_API_KEY to .env.local, then restart the app.");
  }
  return new OpenAI({ apiKey });
}

export function readableError(error: unknown): string {
  if (error instanceof ScrapeError) return error.message;
  if (error instanceof OpenAI.APIError) return error.message;
  if (error instanceof Error && error.name === "TimeoutError") {
    return "The site took too long to answer.";
  }
  return "The brochure couldn't be written. Check the site and try again.";
}

function resolveLinks(raw: string, base: string): BrochureLink[] {
  let parsed: { links?: Array<{ type?: unknown; url?: unknown }> };
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }

  if (!Array.isArray(parsed.links)) return [];

  const landing = new URL(base).toString();
  const seen = new Set<string>();
  const resolved: BrochureLink[] = [];

  for (const link of parsed.links) {
    if (typeof link?.url !== "string") continue;

    let absolute: URL;
    try {
      absolute = new URL(link.url, base);
      absolute.hash = "";
    } catch {
      continue;
    }

    const href = absolute.toString();
    if (href === landing || seen.has(href)) continue;

    try {
      normalizeWebsite(href);
    } catch {
      continue;
    }

    seen.add(href);
    resolved.push({
      type: typeof link.type === "string" && link.type.trim() ? link.type.trim() : "page",
      url: href,
    });

    if (resolved.length === 4) break;
  }

  return resolved;
}

async function readPage(url: string): Promise<string> {
  try {
    return await fetchWebsiteContents(url);
  } catch {
    return "";
  }
}
