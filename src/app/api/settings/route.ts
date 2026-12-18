import { NextRequest, NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";
import { getDb } from "@/lib/db";
import { getSettings, updateSettings } from "@/lib/services";
import { settingsSchema } from "@/lib/validators";

export async function GET() {
  try {
    const auth = await requireApiAuth();
    if ("response" in auth) return auth.response;
    return NextResponse.json({ settings: getSettings(getDb()) });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const auth = await requireApiAuth(["admin"]);
    if ("response" in auth) return auth.response;
    const body = settingsSchema.parse(await req.json());
    const settings = updateSettings(getDb(), body, auth.user);
    return NextResponse.json({ settings });
  } catch (err) {
    return handleApiError(err);
  }
}
