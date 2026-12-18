import { NextRequest, NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";
import { getDb } from "@/lib/db";
import { listStockReceipts, receiveMoreStock } from "@/lib/services";
import { receiveStockSchema } from "@/lib/validators";

export async function GET(req: NextRequest) {
  try {
    const auth = await requireApiAuth();
    if ("response" in auth) return auth.response;
    const { searchParams } = new URL(req.url);
    const receipts = listStockReceipts(getDb(), {
      search: searchParams.get("search") ?? undefined,
      shipmentRef: searchParams.get("shipmentRef") ?? undefined,
      dateFrom: searchParams.get("dateFrom") ?? undefined,
      dateTo: searchParams.get("dateTo") ?? undefined,
      limit: Number(searchParams.get("limit") || 100),
    });
    return NextResponse.json({ receipts });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireApiAuth(["admin", "manager"]);
    if ("response" in auth) return auth.response;
    const body = receiveStockSchema.parse(await req.json());
    const result = receiveMoreStock(getDb(), body, auth.user);
    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
