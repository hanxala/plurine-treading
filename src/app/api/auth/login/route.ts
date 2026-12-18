import { NextResponse } from "next/server";
import { attachSessionCookie, verifyPassword } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";
import { getDb } from "@/lib/db";
import { logAudit } from "@/lib/services";
import type { UserRole } from "@/lib/types";
import { loginSchema } from "@/lib/validators";

export async function POST(req: Request) {
  try {
    const body = loginSchema.parse(await req.json());
    const db = getDb();
    const row = db
      .prepare("SELECT * FROM users WHERE LOWER(username) = LOWER(?) AND is_active = 1")
      .get(body.username) as
      | {
          id: number;
          username: string;
          full_name: string;
          email: string;
          password_hash: string;
          role: UserRole;
          is_active: number;
        }
      | undefined;

    if (!row || !verifyPassword(body.password, row.password_hash)) {
      return NextResponse.json({ error: "Invalid username or password." }, { status: 401 });
    }

    logAudit(db, {
      userId: row.id,
      userName: row.full_name,
      action: "USER_LOGIN",
      entityType: "auth",
      entityId: row.username,
      summary: `${row.full_name} (${row.role}) signed in`,
    });

    const res = NextResponse.json({
      user: {
        id: row.id,
        username: row.username,
        fullName: row.full_name,
        email: row.email,
        role: row.role,
        isActive: row.is_active,
      },
    });
    attachSessionCookie(res, row.id, row.role);
    return res;
  } catch (err) {
    return handleApiError(err);
  }
}
