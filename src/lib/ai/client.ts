import Anthropic from "@anthropic-ai/sdk";
import { AiOutputStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";

// AI subsystem (ARCHITECTURE.md §11). Two call sites, both budget-gated per org.
// Haiku for high-volume receipt OCR; Sonnet for the few quality-sensitive
// report summaries. NEVER a frontier model at runtime.

export const MODELS = {
  RECEIPT_OCR: "claude-haiku-4-5",
  REPORT_SUMMARY: "claude-sonnet-5",
} as const;

// Pricing in cents per token (input, output). Sources: Haiku 4.5 $1/$5 per 1M;
// Sonnet 5 $3/$15 per 1M. Kept in one place so cost math lives with the models.
const PRICING: Record<string, { inCentsPerTok: number; outCentsPerTok: number }> = {
  "claude-haiku-4-5": { inCentsPerTok: 100 / 1_000_000, outCentsPerTok: 500 / 1_000_000 },
  "claude-sonnet-5": { inCentsPerTok: 300 / 1_000_000, outCentsPerTok: 1500 / 1_000_000 },
};

export class AiBudgetExceededError extends Error {
  constructor(message = "Org AI budget exhausted") {
    super(message);
    this.name = "AiBudgetExceededError";
  }
}

function anthropic(): Anthropic {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new Error("ANTHROPIC_API_KEY is not set");
  return new Anthropic({ apiKey });
}

/** Cost in whole cents for a model run, rounded up so budget always decrements. */
function costCentsFor(model: string, usage: { input_tokens: number; output_tokens: number }): number {
  const p = PRICING[model];
  if (!p) return 0;
  const exact = usage.input_tokens * p.inCentsPerTok + usage.output_tokens * p.outCentsPerTok;
  return Math.max(1, Math.ceil(exact));
}

/**
 * Budget gate (§4.3, §11): throws AiBudgetExceededError when the org's recorded
 * AI spend has reached its ceiling. Call BEFORE every AI call.
 */
export async function assertAiBudget(orgId: string): Promise<void> {
  const [org, agg] = await Promise.all([
    prisma.organization.findUniqueOrThrow({
      where: { id: orgId },
      select: { aiBudgetCents: true },
    }),
    prisma.aiOutput.aggregate({
      where: { orgId },
      _sum: { costCents: true },
    }),
  ]);
  const spent = agg._sum.costCents ?? 0;
  if (spent >= org.aiBudgetCents) {
    throw new AiBudgetExceededError(
      `Org AI budget of ${org.aiBudgetCents}¢ reached (spent ${spent}¢)`,
    );
  }
}

export type OcrResult = {
  vendor: string | null;
  amount: number | null; // major units (e.g. dollars) as extracted
  currency: string | null;
  date: string | null; // ISO date if determinable
  category: string | null;
  tax: number | null;
};

/**
 * Receipt OCR (§7). Budget-gated. Inserts an AiOutput row (QUEUED→RUNNING)
 * BEFORE the API call so a crashed call is visible in the ledger, then calls
 * Claude Haiku with vision, prompting for strict JSON. Returns the parsed
 * suggestion — never auto-committed; the user edits before saving.
 */
export async function runReceiptOcr(
  orgId: string,
  receiptId: string,
  image: { base64: string; contentType: string },
): Promise<{ aiOutputId: string; result: OcrResult | null }> {
  await assertAiBudget(orgId);

  const model = MODELS.RECEIPT_OCR;
  const aiOutput = await prisma.aiOutput.create({
    data: {
      orgId,
      kind: "receipt_ocr",
      model,
      status: AiOutputStatus.RUNNING,
      inputRef: receiptId,
    },
    select: { id: true },
  });

  try {
    const client = anthropic();
    const message = await client.messages.create({
      model,
      max_tokens: 1024,
      system:
        "You extract structured data from a receipt image. Respond with ONLY a " +
        "JSON object and no prose. Keys: vendor (string), amount (number, the " +
        "grand total in major currency units), currency (ISO 4217 string), date " +
        "(ISO 8601 date string), category (one of AIRFARE, LODGING, MEALS, " +
        "GROUND_TRANSPORT, RENTAL_CAR, FUEL, REGISTRATION, ENTERTAINMENT, " +
        "SUPPLIES, OTHER), tax (number or null). Use null for anything you cannot read.",
      messages: [
        {
          role: "user",
          content: [
            {
              type: "image",
              source: {
                type: "base64",
                media_type: image.contentType as "image/png" | "image/jpeg" | "image/gif" | "image/webp",
                data: image.base64,
              },
            },
            { type: "text", text: "Extract the receipt fields as JSON." },
          ],
        },
      ],
    });

    const text = message.content
      .filter((b): b is Anthropic.TextBlock => b.type === "text")
      .map((b) => b.text)
      .join("");
    const result = parseOcrJson(text);
    const costCents = costCentsFor(model, message.usage);

    await prisma.aiOutput.update({
      where: { id: aiOutput.id },
      data: {
        status: AiOutputStatus.READY,
        costCents,
        resultJson: result as object,
      },
    });
    await prisma.receipt.update({
      where: { id: receiptId },
      data: { ocrOutputId: aiOutput.id },
    });

    return { aiOutputId: aiOutput.id, result };
  } catch (err) {
    await prisma.aiOutput.update({
      where: { id: aiOutput.id },
      data: {
        status: AiOutputStatus.FAILED,
        error: err instanceof Error ? err.message : "OCR failed",
      },
    });
    // OCR failure degrades gracefully (§7): the caller falls back to manual entry.
    return { aiOutputId: aiOutput.id, result: null };
  }
}

function parseOcrJson(text: string): OcrResult | null {
  try {
    const start = text.indexOf("{");
    const end = text.lastIndexOf("}");
    if (start === -1 || end === -1) return null;
    const raw = JSON.parse(text.slice(start, end + 1));
    return {
      vendor: typeof raw.vendor === "string" ? raw.vendor : null,
      amount: typeof raw.amount === "number" ? raw.amount : null,
      currency: typeof raw.currency === "string" ? raw.currency : null,
      date: typeof raw.date === "string" ? raw.date : null,
      category: typeof raw.category === "string" ? raw.category : null,
      tax: typeof raw.tax === "number" ? raw.tax : null,
    };
  } catch {
    return null;
  }
}

/**
 * Expense-report summary (§11). Budget-gated. Low-volume, quality-sensitive →
 * Claude Sonnet. Returns prose or null on failure.
 */
export async function generateReportSummary(
  orgId: string,
  prompt: string,
  inputRef?: string,
): Promise<{ aiOutputId: string; summary: string | null }> {
  await assertAiBudget(orgId);

  const model = MODELS.REPORT_SUMMARY;
  const aiOutput = await prisma.aiOutput.create({
    data: {
      orgId,
      kind: "report_summary",
      model,
      status: AiOutputStatus.RUNNING,
      inputRef: inputRef ?? null,
    },
    select: { id: true },
  });

  try {
    const client = anthropic();
    const message = await client.messages.create({
      model,
      max_tokens: 1024,
      thinking: { type: "disabled" },
      system:
        "You are a finance assistant. Write a concise, factual summary of a " +
        "business trip's expenses for an approver. Plain prose, no preamble.",
      messages: [{ role: "user", content: prompt }],
    });

    const summary = message.content
      .filter((b): b is Anthropic.TextBlock => b.type === "text")
      .map((b) => b.text)
      .join("")
      .trim();
    const costCents = costCentsFor(model, message.usage);

    await prisma.aiOutput.update({
      where: { id: aiOutput.id },
      data: {
        status: AiOutputStatus.READY,
        costCents,
        resultJson: { summary },
      },
    });

    return { aiOutputId: aiOutput.id, summary };
  } catch (err) {
    await prisma.aiOutput.update({
      where: { id: aiOutput.id },
      data: {
        status: AiOutputStatus.FAILED,
        error: err instanceof Error ? err.message : "Summary failed",
      },
    });
    return { aiOutputId: aiOutput.id, summary: null };
  }
}
