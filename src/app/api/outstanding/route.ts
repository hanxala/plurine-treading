import { NextRequest, NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";
import { getDb } from "@/lib/db";
import { getOutstandingInvoices } from "@/lib/services";

export async function GET(req: NextRequest) {
  try {
    const auth = await requireApiAuth();
    if ("response" in auth) return auth.response;
    const { searchParams } = new URL(req.url);
    const customerIdRaw = searchParams.get("customerId");
    const minRaw = searchParams.get("minAmount");
    const maxRaw = searchParams.get("maxAmount");

    const data = getOutstandingInvoices(getDb(), {
      customerId: customerIdRaw ? Number(customerIdRaw) : undefined,
      dateFrom: searchParams.get("dateFrom") ?? undefined,
      dateTo: searchParams.get("dateTo") ?? undefined,
      minAmount: minRaw !== null && minRaw !== "" ? Number(minRaw) : undefined,
      maxAmount: maxRaw !== null && maxRaw !== "" ? Number(maxRaw) : undefined,
      overdueStatus: searchParams.get("overdueStatus") ?? undefined,
      agingBucket: searchParams.get("agingBucket") ?? undefined,
    });
    return NextResponse.json(data);
  } catch (err) {
    return handleApiError(err);
  }
}
