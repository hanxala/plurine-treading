import { NextRequest, NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";
import { getDb } from "@/lib/db";
import { daysAgoISO, todayISO } from "@/lib/format";
import { generateReport } from "@/lib/services";

export async function GET(req: NextRequest) {
  try {
    const auth = await requireApiAuth();
    if ("response" in auth) return auth.response;
    const { searchParams } = new URL(req.url);
    const rawType = searchParams.get("type") || "sales";
    const allowed = ["sales", "profit", "stock", "customer_balances", "outstanding", "payments"] as const;
    const type = allowed.includes(rawType as (typeof allowed)[number])
      ? (rawType as (typeof allowed)[number])
      : "sales";
    const dateFrom = searchParams.get("dateFrom") || daysAgoISO(120);
    const dateTo = searchParams.get("dateTo") || todayISO();
    const rawGroup = searchParams.get("groupBy") || "invoice";
    const groupBy =
      rawGroup === "product" || rawGroup === "customer" ? rawGroup : "invoice";

    const report = generateReport(getDb(), type, dateFrom, dateTo, groupBy);
    return NextResponse.json(report);
  } catch (err) {
    return handleApiError(err);
  }
}
