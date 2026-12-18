import { NextRequest, NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";
import { getDb } from "@/lib/db";
import { createProductWithInitialStock, listProducts } from "@/lib/services";
import { createProductSchema } from "@/lib/validators";

export async function GET(req: NextRequest) {
  try {
    const auth = await requireApiAuth();
    if ("response" in auth) return auth.response;
    const { searchParams } = new URL(req.url);
    const products = listProducts(getDb(), {
      search: searchParams.get("search") ?? undefined,
      category: searchParams.get("category") ?? undefined,
      stockFilter: searchParams.get("stockFilter") ?? undefined,
      includeInactive: searchParams.get("includeInactive") === "true",
    });
    return NextResponse.json({ products });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireApiAuth(["admin", "manager"]);
    if ("response" in auth) return auth.response;
    const body = createProductSchema.parse(await req.json());
    const result = createProductWithInitialStock(getDb(), body, auth.user);
    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
