import { NextRequest, NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";
import { getDb } from "@/lib/db";
import { daysAgoISO, todayISO } from "@/lib/format";
import { getDashboardSummary } from "@/lib/services";

export async function GET(req: NextRequest) {
  try {
    const auth = await requireApiAuth();
    if ("response" in auth) return auth.response;
    const { searchParams } = new URL(req.url);
    const dateFrom = searchParams.get("dateFrom") || daysAgoISO(120);
    const dateTo = searchParams.get("dateTo") || todayISO();
    const summary = getDashboardSummary(getDb(), dateFrom, dateTo);
    return NextResponse.json(summary);
  } catch (err) {
    return handleApiError(err);
  }
}
