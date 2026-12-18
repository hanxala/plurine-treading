import { NextRequest, NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";
import { getDb } from "@/lib/db";
import { allocateUnallocatedPayment } from "@/lib/services";
import { allocatePaymentSchema } from "@/lib/validators";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireApiAuth();
    if ("response" in auth) return auth.response;
    const { id } = await context.params;
    const body = allocatePaymentSchema.parse(await req.json());
    const payment = allocateUnallocatedPayment(getDb(), Number(id), body.allocations, auth.user);
    return NextResponse.json({ payment });
  } catch (err) {
    return handleApiError(err);
  }
}
