import { NextRequest, NextResponse } from "next/server";
import { hashPassword, requireApiAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";
import { getDb } from "@/lib/db";
import { logAudit } from "@/lib/services";
import { createUserSchema, updateUserSchema } from "@/lib/validators";

export async function GET() {
  try {
    const auth = await requireApiAuth(["admin"]);
    if ("response" in auth) return auth.response;
    const users = getDb()
      .prepare(
        "SELECT id, username, full_name, email, role, is_active, created_at FROM users ORDER BY id ASC"
      )
      .all() as Record<string, unknown>[];
    return NextResponse.json({
      users: users.map((u) => ({
        id: Number(u.id),
        username: String(u.username),
        fullName: String(u.full_name),
        email: String(u.email ?? ""),
        role: String(u.role),
        isActive: Number(u.is_active),
        createdAt: String(u.created_at),
      })),
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireApiAuth(["admin"]);
    if ("response" in auth) return auth.response;
    const body = createUserSchema.parse(await req.json());
    const db = getDb();
    const info = db
      .prepare(
        "INSERT INTO users (username, full_name, email, password_hash, role, is_active) VALUES (?, ?, ?, ?, ?, 1)"
      )
      .run(body.username.toLowerCase(), body.fullName, body.email, hashPassword(body.password), body.role);
    logAudit(db, {
      userId: auth.user.id,
      userName: auth.user.fullName,
      action: "USER_CREATED",
      entityType: "user",
      entityId: body.username,
      summary: `Created user ${body.fullName} (${body.role})`,
    });
    return NextResponse.json({ id: Number(info.lastInsertRowid) }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const auth = await requireApiAuth(["admin"]);
    if ("response" in auth) return auth.response;
    const raw = (await req.json()) as Record<string, unknown>;
    const userId = Number(raw.id);
    if (!userId) return NextResponse.json({ error: "User id is required." }, { status: 400 });
    const body = updateUserSchema.parse(raw);
    const db = getDb();
    const existing = db.prepare("SELECT * FROM users WHERE id = ?").get(userId) as
      | Record<string, unknown>
      | undefined;
    if (!existing) return NextResponse.json({ error: "User not found." }, { status: 404 });

    db.prepare(
      "UPDATE users SET full_name = ?, email = ?, role = ?, is_active = ?, password_hash = ? WHERE id = ?"
    ).run(
      body.fullName ?? String(existing.full_name),
      body.email ?? String(existing.email ?? ""),
      body.role ?? String(existing.role),
      body.isActive ?? Number(existing.is_active),
      body.password ? hashPassword(body.password) : String(existing.password_hash),
      userId
    );

    logAudit(db, {
      userId: auth.user.id,
      userName: auth.user.fullName,
      action: "USER_UPDATED",
      entityType: "user",
      entityId: String(existing.username),
      summary: `Updated user ${String(existing.username)}`,
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
