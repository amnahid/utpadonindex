import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCurrentSession } from "@/lib/auth";
import { unlockContactAtomic } from "@/lib/data/repository";

const Schema = z.object({
  contactId: z.string().min(3),
});

export async function POST(request: NextRequest) {
  const session = await getCurrentSession();
  if (!session) {
    return NextResponse.json(
      { ok: false, message: "Please sign in to unlock verified contacts." },
      { status: 401 }
    );
  }

  if (session.user.role === "agent") {
    return NextResponse.json(
      { ok: false, message: "Field agents cannot unlock monetization contacts." },
      { status: 403 }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = Schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, message: "Invalid contactId." }, { status: 400 });
  }

  const result = await unlockContactAtomic({
    userId: session.user.id,
    userRole: session.user.role,
    contactId: parsed.data.contactId,
  });

  if (!result?.ok) {
    const status =
      result?.error === "INSUFFICIENT_CREDITS"
        ? 402
        : result?.error === "CONTACT_COOLDOWN"
        ? 429
        : result?.error === "PURPOSE_ISOLATION_VIOLATION"
        ? 403
        : 400;
    return NextResponse.json(result, { status });
  }

  return NextResponse.json(result);
}
