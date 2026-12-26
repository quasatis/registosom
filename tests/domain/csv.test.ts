import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { csvEscape, toCsv } from "../../services/domain/src/csv.ts";
import { usageReportPdf, usageReportXlsx, type UsageReportExport } from "../../services/domain/src/usage-report-export.ts";

describe("exportação CSV", () => {
  it("escapa vírgulas e aspas", () => {
    assert.equal(csvEscape('Jay, "Oliver"'), '"Jay, ""Oliver"""');
  });

  it("começa com BOM e separa linhas", () => {
    const csv = toCsv([
      ["campo", "valor"],
      ["fonte", "Radio 5"],
    ]);
    assert.equal(csv.startsWith("\uFEFF"), true);
    assert.equal(csv.includes("fonte,Radio 5"), true);
  });

  it("gera Excel e PDF do mesmo relatório", async () => {
    const report: UsageReportExport = {
      from: "2026-12-26T00:00:00.000Z",
      to: "2026-12-27T00:00:00.000Z",
      filters: { sourceName: "Radio 5", recordingLabel: null, status: "closed" },
      coverage: { capturedMs: 1000, uncoveredMs: 2000, ratio: 0.333 },
      windows: { unknown: 1, ambiguous: 0, insufficient_signal: 0, failed: 0 },
      plays: { count: 1, identifiedDurationMs: 500 },
      airplays: {
        data: [
          {
            sourceName: "Radio 5",
            recordingDocumentId: "abc",
            title: "Você Me Kuia",
            artist: "Jay Oliver",
            startedAt: "2026-12-26T11:00:00.000Z",
            endedAt: "2026-12-26T11:00:10.000Z",
            durationMs: 10000,
            status: "closed",
          },
        ],
      },
      unknowns: {
        data: [
          {
            sourceName: "Radio 5",
            title: null,
            artist: null,
            startedAt: "2026-12-26T11:01:00.000Z",
            endedAt: "2026-12-26T11:01:10.000Z",
            status: "succeeded",
            decision: "unknown",
          },
        ],
      },
    };
    const generatedAt = new Date("2026-12-26T12:00:00.000Z");
    const xlsx = await usageReportXlsx(report, generatedAt);
    const pdf = await usageReportPdf(report, generatedAt);
    assert.equal(xlsx.subarray(0, 2).toString("utf8"), "PK");
    assert.equal(pdf.subarray(0, 5).toString("utf8"), "%PDF-");
  });
});
