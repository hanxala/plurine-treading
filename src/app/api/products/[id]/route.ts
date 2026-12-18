import { NextRequest, NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";
import { getDb } from "@/lib/db";
import { getProductDetail, logAudit } from "@/lib/services";
import { updateProductSchema } from "@/lib/validators";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireApiAuth();
    if ("response" in auth) return auth.response;
    const { id } = await context.params;
    const detail = getProductDetail(getDb(), Number(id));
    if (!detail) return NextResponse.json({ error: "Product not found." }, { status: 404 });
    return NextResponse.json(detail);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireApiAuth(["admin", "manager"]);
    if ("response" in auth) return auth.response;
    const { id } = await context.params;
    const productId = Number(id);
    const body = updateProductSchema.parse(await req.json());
    const db = getDb();
    const existing = db.prepare("SELECT * FROM products WHERE id = ?").get(productId) as
      | Record<string, unknown>
      | undefined;
    if (!existing) return NextResponse.json({ error: "Product not found." }, { status: 404 });

    const size = body.size !== undefined ? body.size : String(existing.size ?? "");
    const color = body.color !== undefined ? body.color : String(existing.color ?? "");
    const style = body.style !== undefined ? body.style : String(existing.style ?? "");
    const variant = [size, color, style].filter(Boolean).join(" • ");

    db.prepare(
      `UPDATE products
       SET name = ?, category = ?, variant = ?, size = ?, color = ?, style = ?,
           default_selling_price = ?, reorder_level = ?, notes = ?, is_active = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      body.name ?? String(existing.name),
      body.category ?? String(existing.category),
      variant,
      size,
      color,
      style,
      body.defaultSellingPrice ?? Number(existing.default_selling_price),
      body.reorderLevel ?? Number(existing.reorder_level),
      body.notes ?? String(existing.notes ?? ""),
      body.isActive ?? Number(existing.is_active),
      productId
    );

    logAudit(db, {
      userId: auth.user.id,
      userName: auth.user.fullName,
      action: "PRODUCT_UPDATED",
      entityType: "product",
      entityId: productId,
      summary: `Updated product details for ${String(existing.sku)}`,
      details: body,
    });

    return NextResponse.json(getProductDetail(db, productId));
  } catch (err) {
    return handleApiError(err);
  }
}
