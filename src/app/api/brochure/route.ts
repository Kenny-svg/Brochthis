import {
  brochureSystemPrompt,
  getBrochureUserPrompt,
  openai,
  parseBrochureRequest,
  readableError,
  selectRelevantLinks,
} from "@/lib/brochure";
import { fetchWebsite, ScrapeError } from "@/lib/scraper";
import type { BrochureEvent } from "@/lib/types";

export async function POST(request: Request) {
  let input: ReturnType<typeof parseBrochureRequest>;
  try {
    input = parseBrochureRequest(await request.json());
  } catch (error) {
    const message = error instanceof ScrapeError ? error.message : "Send a company name and a website.";
    return Response.json({ error: message }, { status: 400 });
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: BrochureEvent) => {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
      };

      try {
        send({
          type: "status",
          step: "read",
          message: "Reading the landing page",
        });
        const site = await fetchWebsite(input.url);

        send({
          type: "status",
          step: "choose",
          message: "Choosing the pages that belong in the brochure",
        });
        const links = await selectRelevantLinks(input.url, site.links);
        send({ type: "links", links });

        send({
          type: "status",
          step: "write",
          message: "Writing the brochure",
        });
        const userPrompt = await getBrochureUserPrompt(input.companyName, site.contents, links);
        const completion = await openai().chat.completions.create({
          model: process.env.OPENAI_BROCHURE_MODEL || "gpt-6-luna",
          reasoning_effort: "none",
          messages: [
            { role: "system", content: brochureSystemPrompt(input.tone) },
            { role: "user", content: userPrompt },
          ],
          stream: true,
        });

        for await (const chunk of completion) {
          const text = chunk.choices[0]?.delta?.content ?? "";
          if (text) send({ type: "delta", text });
        }

        send({ type: "done" });
      } catch (error) {
        send({ type: "error", message: readableError(error) });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
