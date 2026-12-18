import { NextRequest, NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";
import { getDb } from "@/lib/db";
import { getCustomerById, listInvoices, listPayments, logAudit } from "@/lib/services";
import { customerSchema } from "@/lib/validators";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireApiAuth();
    if ("response" in auth) return auth.response;
    const { id } = await context.params;
    const customerId = Number(id);
    const db = getDb();
    const customer = getCustomerById(db, customerId);
    if (!customer) return NextResponse.json({ error: "Customer not found." }, { status: 404 });
    const invoices = listInvoices(db, { customerId, includeVoid: true });
    const payments = listPayments(db, { customerId, includeReversed: true });
    return NextResponse.json({ customer, invoices, payments });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireApiAuth();
    if ("response" in auth) return auth.response;
    const { id } = await context.params;
    const customerId = Number(id);
    const body = customerSchema.partial().parse(await req.json());
    const db = getDb();
    const existing = db.prepare("SELECT * FROM customers WHERE id = ?").get(customerId) as
      | Record<string, unknown>
      | undefined;
    if (!existing) return NextResponse.json({ error: "Customer not found." }, { status: 404 });

    db.prepare(
      `UPDATE customers
       SET name = ?, contact_person = ?, phone = ?, email = ?, market = ?,
           address = ?, tax_pin = ?, default_payment_terms_days = ?, credit_limit = ?, notes = ?
       WHERE id = ?`
    ).run(
      body.name ?? String(existing.name),
      body.contactPerson ?? String(existing.contact_person ?? ""),
      body.phone ?? String(existing.phone ?? ""),
      body.email ?? String(existing.email ?? ""),
      body.market ?? String(existing.market ?? "Nairobi CBD"),
      body.address ?? String(existing.address ?? ""),
      body.taxPin ?? String(existing.tax_pin ?? ""),
      body.defaultPaymentTermsDays ?? Number(existing.default_payment_terms_days ?? 90),
      body.creditLimit ?? Number(existing.credit_limit ?? 0),
      body.notes ?? String(existing.notes ?? ""),
      customerId
    );

    logAudit(db, {
      userId: auth.user.id,
      userName: auth.user.fullName,
      action: "CUSTOMER_UPDATED",
      entityType: "customer",
      entityId: customerId,
      summary: `Updated customer "${body.name ?? String(existing.name)}"`,
    });

    return NextResponse.json({ customer: getCustomerById(db, customerId) });
  } catch (err) {
    return handleApiError(err);
  }
}
