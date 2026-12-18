import { NextRequest, NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";
import { getDb } from "@/lib/db";
import { getInvoiceDetail, getSettings } from "@/lib/services";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireApiAuth();
    if ("response" in auth) return auth.response;
    const { id } = await context.params;
    const db = getDb();
    const invoice = getInvoiceDetail(db, Number(id));
    if (!invoice) return NextResponse.json({ error: "Invoice not found." }, { status: 404 });
    const settings = getSettings(db);
    return NextResponse.json({ invoice, settings });
  } catch (err) {
    return handleApiError(err);
  }
}
