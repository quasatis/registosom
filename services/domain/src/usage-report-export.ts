import ExcelJS from "exceljs";
import PDFDocument from "pdfkit";
import { formatLuanda, toCsv, USAGE_REPORT_VERSION } from "./csv.js";

export type UsageReportExport = {
  from: string;
  to: string;
  filters: {
    sourceName: string | null;
    recordingLabel: string | null;
    status: string | null;
  };
  coverage: {
    capturedMs: number;
    uncoveredMs: number;
    ratio: number;
  };
  windows: {
    unknown: number;
    ambiguous: number;
    insufficient_signal: number;
    failed: number;
  };
  plays: {
    count: number;
    identifiedDurationMs: number;
  };
  airplays: {
    data: Array<{
      sourceName: unknown;
      recordingDocumentId: unknown;
      title: string | null;
      artist: string | null;
      startedAt: unknown;
      endedAt: unknown;
      durationMs: number | null;
      status: unknown;
    }>;
  };
  unknowns: {
    data: Array<{
      sourceName: unknown;
      title: string | null;
      artist: string | null;
      startedAt: unknown;
      endedAt: unknown;
      status: unknown;
      decision: unknown;
    }>;
  };
};

const NOTE = "O tempo sem janelas é sem captação, não ausência de música.";

function isoValue(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  const date = new Date(String(value));
  return Number.isNaN(date.getTime()) ? String(value ?? "") : date.toISOString();
}

function statusLabel(value: unknown): string {
  if (value === "open") return "Aberta";
  if (value === "closed") return "Fechada";
  if (value === "failed") return "Falhada";
  if (value === "succeeded") return "Concluída";
  return value ? String(value) : "";
}

function decisionLabel(value: unknown): string {
  if (value === "accepted") return "Aceite";
  if (value === "unknown") return "Sem correspondência";
  if (value === "ambiguous") return "Ambíguo";
  if (value === "insufficient_signal") return "Sinal insuficiente";
  return value ? String(value) : "";
}

export function summaryRows(report: UsageReportExport, generatedAt: Date): unknown[][] {
  return [
    ["campo", "valor"],
    ["versao", USAGE_REPORT_VERSION],
    ["gerado_em_utc", generatedAt.toISOString()],
    ["gerado_em_luanda", formatLuanda(generatedAt)],
    ["de_utc", report.from],
    ["ate_utc", report.to],
    ["de_luanda", formatLuanda(report.from)],
    ["ate_luanda", formatLuanda(report.to)],
    ["fonte", report.filters.sourceName ?? "Todas"],
    ["gravacao", report.filters.recordingLabel ?? "Todas"],
    ["estado", report.filters.status ? statusLabel(report.filters.status) : "Todos"],
    ["passagens", report.plays.count],
    ["duracao_identificada_ms", report.plays.identifiedDurationMs],
    ["tempo_captado_ms", report.coverage.capturedMs],
    ["sem_captacao_ms", report.coverage.uncoveredMs],
    ["cobertura", report.coverage.ratio],
    ["sem_correspondencia", report.windows.unknown],
    ["ambiguas", report.windows.ambiguous],
    ["sinal_insuficiente", report.windows.insufficient_signal],
    ["janelas_falhadas", report.windows.failed],
    ["nota", NOTE],
  ];
}

export function detailRows(report: UsageReportExport): unknown[][] {
  return [
    ["tipo", "fonte", "gravacao", "artista", "inicio_utc", "fim_utc", "inicio_luanda", "fim_luanda", "duracao_ms", "estado", "decisao"],
    ...report.airplays.data.map((item) => [
      "passagem",
      item.sourceName,
      item.title ?? item.recordingDocumentId,
      item.artist ?? "",
      isoValue(item.startedAt),
      isoValue(item.endedAt),
      formatLuanda(item.startedAt as string),
      formatLuanda(item.endedAt as string),
      item.durationMs ?? "",
      statusLabel(item.status),
      "Aceite",
    ]),
    ...report.unknowns.data.map((item) => [
      "janela",
      item.sourceName,
      item.title ?? "",
      item.artist ?? "",
      isoValue(item.startedAt),
      isoValue(item.endedAt),
      formatLuanda(item.startedAt as string),
      formatLuanda(item.endedAt as string),
      "",
      statusLabel(item.status),
      decisionLabel(item.decision),
    ]),
  ];
}

export function usageReportCsv(report: UsageReportExport, generatedAt: Date): string {
  return toCsv([...summaryRows(report, generatedAt), [], ...detailRows(report)]);
}

export async function usageReportXlsx(report: UsageReportExport, generatedAt: Date): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Registosom";
  workbook.created = generatedAt;
  const summary = workbook.addWorksheet("Resumo");
  for (const row of summaryRows(report, generatedAt)) summary.addRow(row);
  summary.getColumn(1).width = 28;
  summary.getColumn(2).width = 64;

  const plays = workbook.addWorksheet("Passagens");
  plays.addRow(["fonte", "gravacao", "artista", "inicio_luanda", "fim_luanda", "duracao_ms", "estado"]);
  for (const item of report.airplays.data) {
    plays.addRow([
      item.sourceName,
      item.title ?? item.recordingDocumentId,
      item.artist ?? "",
      formatLuanda(item.startedAt as string),
      formatLuanda(item.endedAt as string),
      item.durationMs ?? "",
      statusLabel(item.status),
    ]);
  }

  const windows = workbook.addWorksheet("Janelas");
  windows.addRow(["fonte", "inicio_luanda", "fim_luanda", "estado", "decisao"]);
  for (const item of report.unknowns.data) {
    windows.addRow([
      item.sourceName,
      formatLuanda(item.startedAt as string),
      formatLuanda(item.endedAt as string),
      statusLabel(item.status),
      decisionLabel(item.decision),
    ]);
  }

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}

export function usageReportPdf(report: UsageReportExport, generatedAt: Date): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 40 });
    const chunks: Buffer[] = [];
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const writeLine = (text: string) => {
      if (doc.y > doc.page.height - doc.page.margins.bottom - 14) doc.addPage();
      doc.text(text);
    };

    doc.fontSize(16).text("Relatório de utilização");
    doc.moveDown(0.4);
    doc.fontSize(9).fillColor("#333333");
    for (const row of summaryRows(report, generatedAt).slice(1)) {
      writeLine(`${row[0]}: ${row[1]}`);
    }

    doc.moveDown();
    doc.fontSize(12).fillColor("#000000");
    writeLine("Passagens identificadas");
    doc.moveDown(0.3);
    doc.fontSize(8);
    if (!report.airplays.data.length) writeLine("Nenhuma passagem neste período.");
    for (const item of report.airplays.data) {
      writeLine(
        `${item.sourceName} · ${item.title ?? item.recordingDocumentId} · ${item.artist ?? "—"} · ${formatLuanda(item.startedAt as string)} – ${formatLuanda(item.endedAt as string)} · ${item.durationMs ?? "—"} ms · ${statusLabel(item.status)}`,
      );
    }

    doc.moveDown();
    doc.fontSize(12).fillColor("#000000");
    writeLine("Janelas sem identificação");
    doc.moveDown(0.3);
    doc.fontSize(8);
    if (!report.unknowns.data.length) writeLine("Nenhuma janela desconhecida, ambígua ou insuficiente neste período.");
    for (const item of report.unknowns.data) {
      writeLine(
        `${item.sourceName} · ${formatLuanda(item.startedAt as string)} – ${formatLuanda(item.endedAt as string)} · ${decisionLabel(item.decision)}`,
      );
    }

    doc.end();
  });
}
