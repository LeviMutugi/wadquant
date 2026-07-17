/** Hard cap on stored extracted text — keeps DB rows and prompt payloads bounded. */
const MAX_STORED_CHARS = 200_000;

/** Hard cap on the combined knowledge context injected into a single LLM prompt. */
const MAX_CONTEXT_CHARS = 12_000;

export type ExtractResult = {
  text: string;
  charCount: number;
  truncated: boolean;
};

/** Extract plaintext from an uploaded knowledge doc buffer. Throws on unparseable content. */
export async function extractText(
  buf: Buffer,
  kind: "TXT" | "MD" | "PDF"
): Promise<ExtractResult> {
  let raw: string;

  if (kind === "PDF") {
    const { PDFParse } = await import("pdf-parse");
    const parser = new PDFParse({ data: buf });
    try {
      raw = (await parser.getText()).text;
    } finally {
      await parser.destroy();
    }
  } else {
    raw = buf.toString("utf-8");
  }

  // Normalize whitespace noise from PDF extraction / CRLF files
  raw = raw.replace(/\r\n/g, "\n").replace(/[ \t]+\n/g, "\n").trim();

  if (!raw) {
    throw new Error("No extractable text found in document");
  }

  const truncated = raw.length > MAX_STORED_CHARS;
  const text = truncated ? raw.slice(0, MAX_STORED_CHARS) : raw;

  return { text, charCount: text.length, truncated };
}

/**
 * Concatenate selected docs into one bounded, labeled block for the LLM prompt.
 * Docs are consumed in order until the combined char budget runs out.
 */
export function buildKnowledgeContext(
  docs: { filename: string; extractedText: string }[]
): string {
  const parts: string[] = [];
  let budget = MAX_CONTEXT_CHARS;
  for (const doc of docs) {
    if (budget <= 0) break;
    const header = `### ${doc.filename}\n`;
    const body = doc.extractedText.slice(0, Math.max(0, budget - header.length));
    if (!body) break;
    parts.push(header + body);
    budget -= header.length + body.length;
  }
  return parts.join("\n\n");
}
