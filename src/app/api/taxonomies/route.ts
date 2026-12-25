import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCurrentSession } from "@/lib/auth";
import { createTaxonomyOption, listTaxonomyOptions } from "@/lib/data/repository";
import type { TaxonomyCategory } from "@/types/domain";

const CategoryEnum = z.enum([
  "entity_classification",
  "sector",
  "industrial_cluster",
  "certification",
  "vendor_need",
]);

const CreateSchema = z.object({
  category: CategoryEnum,
  label: z.string().trim().min(2, "Name must be at least 2 characters.").max(100),
  description: z.string().trim().max(300).optional().or(z.literal("")),
  is_broker_risk: z.boolean().optional(),
});

export async function GET(request: NextRequest) {
  const session = await getCurrentSession();
  const rawCat = request.nextUrl.searchParams.get("category");
  const parsedCat = rawCat ? CategoryEnum.safeParse(rawCat) : null;
  const category: TaxonomyCategory | undefined = parsedCat?.success ? parsedCat.data : undefined;

  const options = await listTaxonomyOptions({
    category,
    viewerRole: session?.user.role ?? "public",
    viewerUserId: session?.user.id ?? null,
  });

  return NextResponse.json({ ok: true, count: options.length, options });
}

export async function POST(request: NextRequest) {
  const session = await getCurrentSession();
  if (!session) {
    return NextResponse.json({ ok: false, message: "Authentication required." }, { status: 401 });
  }
  if (session.user.role !== "admin" && session.user.role !== "agent") {
    return NextResponse.json(
      { ok: false, message: "Only Field Agents and Admins can propose or create options." },
      { status: 403 }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = CreateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, message: parsed.error.issues[0]?.message || "Invalid taxonomy input." },
      { status: 400 }
    );
  }

  const result = await createTaxonomyOption({
    category: parsed.data.category,
    label: parsed.data.label,
    description: parsed.data.description || null,
    is_broker_risk: parsed.data.is_broker_risk,
    actor: session.user,
  });

  if (!result.ok) {
    return NextResponse.json(
      { ok: false, error: result.error, message: result.message },
      { status: result.error === "DUPLICATE" ? 409 : 503 }
    );
  }

  return NextResponse.json(
    {
      ok: true,
      option: result.option,
      pendingApproval: result.option.status === "pending",
    },
    { status: 201 }
  );
}
