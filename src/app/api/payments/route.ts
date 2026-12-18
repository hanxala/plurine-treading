import { NextRequest, NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";
import { getDb } from "@/lib/db";
import { listPayments, recordCustomerPayment } from "@/lib/services";
import { recordPaymentSchema } from "@/lib/validators";

export async function GET(req: NextRequest) {
  try {
    const auth = await requireApiAuth();
    if ("response" in auth) return auth.response;
    const { searchParams } = new URL(req.url);
    const customerIdRaw = searchParams.get("customerId");
    const payments = listPayments(getDb(), {
      customerId: customerIdRaw ? Number(customerIdRaw) : undefined,
      dateFrom: searchParams.get("dateFrom") ?? undefined,
      dateTo: searchParams.get("dateTo") ?? undefined,
      method: searchParams.get("method") ?? undefined,
      search: searchParams.get("search") ?? undefined,
      includeReversed: searchParams.get("includeReversed") !== "false",
    });
    return NextResponse.json({ payments });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireApiAuth();
    if ("response" in auth) return auth.response;
    const body = recordPaymentSchema.parse(await req.json());
    const payment = recordCustomerPayment(getDb(), body, auth.user);
    return NextResponse.json({ payment }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
