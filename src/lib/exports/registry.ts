import type { ExportFormat } from "@prisma/client";
import type { Exporter } from "@/lib/exports/types";
import { CsvExporter } from "@/lib/exports/csv";
import { ConcurTemplateExporter } from "@/lib/exports/concur";
import { ExpensifyExporter } from "@/lib/exports/expensify";
import { QuickBooksExporter } from "@/lib/exports/quickbooks";

// Exporter registry (ARCHITECTURE.md §8). Post-v1 ConcurApiAdapter slots in here
// behind the same interface.
export const ExporterRegistry: Record<ExportFormat, Exporter> = {
  CSV: CsvExporter,
  CONCUR: ConcurTemplateExporter,
  EXPENSIFY: ExpensifyExporter,
  QUICKBOOKS: QuickBooksExporter,
};

export function getExporter(format: ExportFormat): Exporter {
  return ExporterRegistry[format];
}
