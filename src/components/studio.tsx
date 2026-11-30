"use client";

import { useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";

import type { BrochureEvent, BrochureLink, BrochureStep, Tone } from "@/lib/types";

const STEPS: { id: BrochureStep; label: string }[] = [
  { id: "read", label: "Read the site" },
  { id: "choose", label: "Pick the pages" },
  { id: "write", label: "Write it" },
];

export function Studio() {
  const [companyName, setCompanyName] = useState("Hugging Face");
  const [url, setUrl] = useState("https://huggingface.co");
  const [tone, setTone] = useState<Tone>("professional");
  const [step, setStep] = useState<BrochureStep | null>(null);
  const [status, setStatus] = useState("");
  const [links, setLinks] = useState<BrochureLink[]>([]);
  const [brochure, setBrochure] = useState("");
  const [error, setError] = useState("");
  const [running, setRunning] = useState(false);
  const [copied, setCopied] = useState(false);
  const sheetRef = useRef<HTMLElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => abortRef.current?.abort();
  }, []);

  useEffect(() => {
    sheetRef.current?.scrollTo({ top: sheetRef.current.scrollHeight, behavior: "smooth" });
  }, [brochure]);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setRunning(true);
    setError("");
    setBrochure("");
    setLinks([]);
    setCopied(false);
    setStep("read");
    setStatus("Reading the landing page");

    try {
      const response = await fetch("/api/brochure", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ companyName, url, tone }),
        signal: controller.signal,
      });

      if (!response.ok || !response.body) {
        const payload = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(payload?.error || "The brochure couldn't be started.");
      }

      await readEvents(response.body, controller.signal, {
        onEvent(next) {
          if (next.type === "status") {
            setStep(next.step);
            setStatus(next.message);
          } else if (next.type === "links") {
            setLinks(next.links);
          } else if (next.type === "delta") {
            setBrochure((current) => current + next.text);
          } else if (next.type === "error") {
            setError(next.message);
          } else if (next.type === "done") {
            setStatus("Ready to read");
            setStep("write");
          }
        },
      });
    } catch (caught) {
      if (controller.signal.aborted) return;
      setError(caught instanceof Error ? caught.message : "The brochure couldn't be written.");
    } finally {
      if (!controller.signal.aborted) setRunning(false);
    }
  }

  async function copyBrochure() {
    await navigator.clipboard.writeText(brochure);
    setCopied(true);
  }

  const title = companyName.trim() || "Untitled company";

  return (
    <div className="min-h-full bg-paper text-ink">
      <div className="mx-auto grid w-full max-w-6xl gap-8 px-5 py-6 lg:grid-cols-[320px_minmax(0,1fr)] lg:items-start lg:px-8 lg:py-6">
        <div className="flex flex-col gap-8">
          <header>
            <p className="text-xs font-semibold tracking-[0.28em] text-ember">BROCHTHIS</p>
            <h1 className="mt-2 font-serif text-[2.35rem] leading-[0.95] tracking-tight">
              A brochure from the website itself.
            </h1>
            <p className="mt-3 max-w-sm text-sm leading-6 text-muted">
              Give it a company and a homepage. It reads the site, keeps the pages a visitor
              would care about, and writes a short piece for customers, investors, and recruits.
            </p>
          </header>

          <form onSubmit={onSubmit} className="flex flex-col gap-5">
            <label className="block">
              <span className="text-xs font-medium tracking-wide text-muted">Company</span>
              <input
                value={companyName}
                onChange={(event) => setCompanyName(event.target.value)}
                disabled={running}
                required
                maxLength={80}
                className="mt-2 w-full border-b border-line bg-transparent py-2 text-lg outline-none transition-colors placeholder:text-muted/70 focus:border-ink disabled:opacity-60"
                placeholder="Hugging Face"
              />
            </label>

            <label className="block">
              <span className="text-xs font-medium tracking-wide text-muted">Website</span>
              <input
                value={url}
                onChange={(event) => setUrl(event.target.value)}
                disabled={running}
                required
                inputMode="url"
                className="mt-2 w-full border-b border-line bg-transparent py-2 text-lg outline-none transition-colors placeholder:text-muted/70 focus:border-ink disabled:opacity-60"
                placeholder="https://huggingface.co"
              />
            </label>

            <fieldset disabled={running}>
              <legend className="text-xs font-medium tracking-wide text-muted">Tone</legend>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <ToneButton
                  selected={tone === "professional"}
                  onClick={() => setTone("professional")}
                  label="Straight"
                  detail="Clear and useful"
                />
                <ToneButton
                  selected={tone === "witty"}
                  onClick={() => setTone("witty")}
                  label="Witty"
                  detail="Short and sharp"
                />
              </div>
            </fieldset>

            <button
              type="submit"
              disabled={running}
              className="mt-2 inline-flex h-12 items-center justify-center rounded-full bg-ink px-5 text-sm font-medium text-sheet transition-transform hover:scale-[1.01] disabled:cursor-wait disabled:opacity-70"
            >
              {running ? "Making the brochure" : "Make the brochure"}
            </button>
          </form>

          <ol className="space-y-3">
            {STEPS.map((item, index) => {
              const active = step === item.id;
              const done = step !== null && STEPS.findIndex((entry) => entry.id === step) > index;
              return (
                <li key={item.id} className="flex items-center gap-3 text-sm">
                  <span
                    className={`grid h-6 w-6 place-items-center rounded-full border text-xs ${
                      active || done
                        ? "border-ember bg-ember text-sheet"
                        : "border-line text-muted"
                    }`}
                  >
                    {index + 1}
                  </span>
                  <span className={active ? "text-ink" : "text-muted"}>{item.label}</span>
                </li>
              );
            })}
          </ol>

          {status ? <p className="text-sm text-muted">{status}</p> : null}
          {error ? (
            <p className="rounded-2xl border border-ember/30 bg-white/50 px-4 py-3 text-sm text-ember">
              {error}
            </p>
          ) : null}

          {links.length > 0 ? (
            <div>
              <p className="text-xs font-medium tracking-wide text-muted">Pages used</p>
              <ul className="mt-2 space-y-1">
                {links.map((link) => (
                  <li key={link.url} className="truncate text-sm">
                    <span className="text-ink">{link.type}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>

        <section
          ref={sheetRef}
          className="sheet relative min-h-[70vh] overflow-auto rounded-[28px] border border-line bg-sheet px-7 py-8 shadow-[0_30px_80px_rgba(70,42,18,0.08)] sm:px-12 sm:py-12"
          aria-live="polite"
        >
          <div className="mb-8 flex items-start justify-between gap-4 border-b border-line pb-6">
            <div>
              <p className="text-xs font-semibold tracking-[0.22em] text-ember">BROCHURE</p>
              <h2 className="mt-2 font-serif text-4xl leading-none tracking-tight sm:text-5xl">{title}</h2>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={copyBrochure}
                disabled={!brochure}
                className="rounded-full border border-line px-3 py-1.5 text-xs text-muted transition-colors hover:border-ink hover:text-ink disabled:opacity-40"
              >
                {copied ? "Copied" : "Copy"}
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                disabled={!brochure}
                className="rounded-full border border-line px-3 py-1.5 text-xs text-muted transition-colors hover:border-ink hover:text-ink disabled:opacity-40"
              >
                Print
              </button>
            </div>
          </div>

          {brochure ? (
            <article className="brochure font-serif text-[1.05rem] leading-8 text-ink">
              <ReactMarkdown
                components={{
                  a: ({ href, children }) => (
                    <a href={href} target="_blank" rel="noreferrer">
                      {children}
                    </a>
                  ),
                }}
              >
                {withoutRepeatedTitle(brochure, title)}
              </ReactMarkdown>
              {running ? <span className="caret" aria-hidden="true" /> : null}
            </article>
          ) : (
            <div className="flex min-h-64 flex-col justify-center">
              <p className="max-w-md font-serif text-3xl leading-tight text-ink/80">
                {running ? status || "Reading the site." : "The brochure will land on this page."}
              </p>
              <p className="mt-4 max-w-sm text-sm leading-6 text-muted">
                Landing page first, then about, company, and careers pages when the site has them.
              </p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

function ToneButton({
  selected,
  onClick,
  label,
  detail,
}: {
  selected: boolean;
  onClick: () => void;
  label: string;
  detail: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={`rounded-2xl border px-3 py-2.5 text-left transition-colors ${
        selected ? "border-ink bg-white" : "border-line bg-transparent hover:border-ink/30"
      }`}
    >
      <span className="block text-sm font-medium">{label}</span>
      <span className="mt-1 block text-xs text-muted">{detail}</span>
    </button>
  );
}

function withoutRepeatedTitle(markdown: string, company: string) {
  const [first, ...rest] = markdown.split("\n");
  const heading = first?.replace(/^#\s+/, "").trim().toLowerCase();
  if (first?.startsWith("# ") && heading === company.trim().toLowerCase()) {
    return rest.join("\n").trimStart();
  }
  return markdown;
}

async function readEvents(
  body: ReadableStream<Uint8Array>,
  signal: AbortSignal,
  handlers: { onEvent: (event: BrochureEvent) => void },
) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (!signal.aborted) {
    const { done, value } = await reader.read();
    buffer += decoder.decode(value, { stream: !done });
    const chunks = buffer.split("\n\n");
    buffer = chunks.pop() ?? "";

    for (const chunk of chunks) {
      const line = chunk.split("\n").find((entry) => entry.startsWith("data: "));
      if (!line) continue;
      handlers.onEvent(JSON.parse(line.slice(6)) as BrochureEvent);
    }

    if (done) break;
  }
}
