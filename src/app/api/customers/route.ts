import { NextRequest, NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";
import { getDb } from "@/lib/db";
import { getCustomerById, listCustomers, logAudit } from "@/lib/services";
import { customerSchema } from "@/lib/validators";

export async function GET(req: NextRequest) {
  try {
    const auth = await requireApiAuth();
    if ("response" in auth) return auth.response;
    const { searchParams } = new URL(req.url);
    const customers = listCustomers(getDb(), searchParams.get("search") ?? undefined);
    return NextResponse.json({ customers });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireApiAuth();
    if ("response" in auth) return auth.response;
    const body = customerSchema.parse(await req.json());
    const db = getDb();
    const info = db
      .prepare(
        `INSERT INTO customers (name, contact_person, phone, email, market, address, tax_pin, default_payment_terms_days, credit_limit, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        body.name,
        body.contactPerson,
        body.phone,
        body.email,
        body.market,
        body.address,
        body.taxPin,
        body.defaultPaymentTermsDays,
        body.creditLimit,
        body.notes
      );
    const id = Number(info.lastInsertRowid);
    logAudit(db, {
      userId: auth.user.id,
      userName: auth.user.fullName,
      action: "CUSTOMER_CREATED",
      entityType: "customer",
      entityId: id,
      summary: `Added wholesale customer "${body.name}" (${body.market})`,
    });
    return NextResponse.json({ customer: getCustomerById(db, id) }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
