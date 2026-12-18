import { NextResponse } from "next/server";
import { unstable_rethrow } from "next/navigation";
import { ZodError } from "zod";
import { AppError } from "./services";

export function handleApiError(err: unknown) {
  unstable_rethrow(err);
  if (err instanceof AppError) {
    return NextResponse.json({ error: err.message }, { status: err.status });
  }
  if (err instanceof ZodError) {
    const first = err.issues[0];
    const msg = first ? `${first.path.join(".")}: ${first.message}`.replace(/^:\s*/, "") : "Invalid request payload.";
    return NextResponse.json({ error: msg, issues: err.issues }, { status: 400 });
  }
  const message = err instanceof Error ? err.message : "Unexpected server error.";
  if (message.includes("UNIQUE constraint failed")) {
    return NextResponse.json({ error: "A record with that unique value already exists." }, { status: 409 });
  }
  console.error("[API Error]", err);
  return NextResponse.json({ error: message }, { status: 500 });
}
