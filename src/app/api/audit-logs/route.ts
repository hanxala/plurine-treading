import { NextRequest, NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";
import { getDb } from "@/lib/db";
import { listAuditLogs } from "@/lib/services";

export async function GET(req: NextRequest) {
  try {
    const auth = await requireApiAuth(["admin", "manager"]);
    if ("response" in auth) return auth.response;
    const { searchParams } = new URL(req.url);
    const limit = Number(searchParams.get("limit") || 150);
    return NextResponse.json({ logs: listAuditLogs(getDb(), limit) });
  } catch (err) {
    return handleApiError(err);
  }
}
