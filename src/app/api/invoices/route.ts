import { NextRequest, NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";
import { getDb } from "@/lib/db";
import { createInvoice, listInvoices } from "@/lib/services";
import { createInvoiceSchema } from "@/lib/validators";

export async function GET(req: NextRequest) {
  try {
    const auth = await requireApiAuth();
    if ("response" in auth) return auth.response;
    const { searchParams } = new URL(req.url);
    const customerIdRaw = searchParams.get("customerId");
    const productIdRaw = searchParams.get("productId");
    const invoices = listInvoices(getDb(), {
      search: searchParams.get("search") ?? undefined,
      customerId: customerIdRaw ? Number(customerIdRaw) : undefined,
      productId: productIdRaw ? Number(productIdRaw) : undefined,
      dateFrom: searchParams.get("dateFrom") ?? undefined,
      dateTo: searchParams.get("dateTo") ?? undefined,
      saleType: searchParams.get("saleType") ?? undefined,
      paymentStatus: searchParams.get("paymentStatus") ?? undefined,
      includeVoid: searchParams.get("includeVoid") !== "false",
    });
    return NextResponse.json({ invoices });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireApiAuth();
    if ("response" in auth) return auth.response;
    const body = createInvoiceSchema.parse(await req.json());
    const invoice = createInvoice(getDb(), body, auth.user);
    return NextResponse.json({ invoice }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
