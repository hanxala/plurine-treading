import fs from "node:fs";
import { NextRequest, NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";
import { DB_FILE, getDb } from "@/lib/db";
import { logAudit } from "@/lib/services";

export async function GET(req: NextRequest) {
  try {
    const auth = await requireApiAuth(["admin"]);
    if ("response" in auth) return auth.response;
    const { searchParams } = new URL(req.url);
    const format = searchParams.get("format") || "json";
    const db = getDb();

    logAudit(db, {
      userId: auth.user.id,
      userName: auth.user.fullName,
      action: "BACKUP_DOWNLOADED",
      entityType: "backup",
      summary: `Downloaded ${format.toUpperCase()} database backup`,
    });

    const dateTag = new Date().toISOString().slice(0, 10);

    if (format === "sqlite") {
      try {
        db.exec("PRAGMA wal_checkpoint(TRUNCATE);");
      } catch {
        // continue
      }
      const buffer = fs.readFileSync(DB_FILE);
      return new NextResponse(buffer, {
        headers: {
          "Content-Type": "application/x-sqlite3",
          "Content-Disposition": `attachment; filename="plurine-trading-backup-${dateTag}.db"`,
        },
      });
    }

    const tables = [
      "settings",
      "products",
      "stock_receipts",
      "customers",
      "invoices",
      "invoice_lines",
      "payments",
      "payment_allocations",
      "audit_logs",
    ];
    const snapshot: Record<string, unknown> = {
      exportedAt: new Date().toISOString(),
      application: "Plurine Trading Management System",
    };
    for (const table of tables) {
      snapshot[table] = db.prepare(`SELECT * FROM ${table}`).all();
    }

    return new NextResponse(JSON.stringify(snapshot, null, 2), {
      headers: {
        "Content-Type": "application/json",
        "Content-Disposition": `attachment; filename="plurine-trading-backup-${dateTag}.json"`,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
