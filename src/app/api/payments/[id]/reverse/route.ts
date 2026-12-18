import { NextRequest, NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";
import { getDb } from "@/lib/db";
import { reversePayment } from "@/lib/services";
import { reasonSchema } from "@/lib/validators";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireApiAuth(["admin", "manager"]);
    if ("response" in auth) return auth.response;
    const { id } = await context.params;
    const body = reasonSchema.parse(await req.json());
    const payment = reversePayment(getDb(), Number(id), body.reason, auth.user);
    return NextResponse.json({ payment });
  } catch (err) {
    return handleApiError(err);
  }
}
