import { NextResponse } from "next/server";
import { getActiveUser } from "@/lib/user";
import { buildExportData } from "@/lib/exporters/build-data";
import { exportToText } from "@/lib/exporters/text-exporter";
import { exportToHtml } from "@/lib/exporters/html-exporter";
import { exportToDocx } from "@/lib/exporters/docx-exporter";

function parseDate(iso: string | null): Date {
  if (!iso) {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
  }
  return new Date(iso + "T00:00:00");
}

function filenameStem(startDate: Date, numDays: number): string {
  const iso = startDate.toISOString().slice(0, 10);
  return `plano-${iso}-${numDays}d`;
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const format = (url.searchParams.get("format") ?? "text").toLowerCase();
  const startDate = parseDate(url.searchParams.get("from"));
  const numDays = Math.max(1, Math.min(30, Number(url.searchParams.get("dias")) || 7));

  const user = await getActiveUser();
  const data = await buildExportData(user.id, user.name ?? "Usuário", startDate, numDays);

  if ("error" in data) {
    return NextResponse.json({ error: data.error }, { status: 400 });
  }

  const stem = filenameStem(startDate, numDays);

  if (format === "text" || format === "txt") {
    return new NextResponse(exportToText(data), {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Content-Disposition": `attachment; filename="${stem}.txt"`,
      },
    });
  }

  if (format === "html") {
    return new NextResponse(exportToHtml(data), {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Content-Disposition": `attachment; filename="${stem}.html"`,
      },
    });
  }

  if (format === "docx") {
    const buffer = await exportToDocx(data);
    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "Content-Disposition": `attachment; filename="${stem}.docx"`,
        "Content-Length": String(buffer.length),
      },
    });
  }

  return NextResponse.json(
    { error: "Formato desconhecido. Use format=text|html|docx" },
    { status: 400 },
  );
}
