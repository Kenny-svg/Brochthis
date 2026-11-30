export type Tone = "professional" | "witty";

export type BrochureLink = {
  type: string;
  url: string;
};

export type BrochureStep = "read" | "choose" | "write";

export type BrochureEvent =
  | { type: "status"; step: BrochureStep; message: string }
  | { type: "links"; links: BrochureLink[] }
  | { type: "delta"; text: string }
  | { type: "done" }
  | { type: "error"; message: string };
