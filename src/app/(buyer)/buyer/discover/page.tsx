import { getCurrentSession } from "@/lib/auth";
import { getGroupedTaxonomies, listFactories } from "@/lib/data/repository";
import { BuyerDiscoverClient } from "@/components/buyer/BuyerDiscoverClient";

export default async function BuyerDiscoverPage() {
  const session = await getCurrentSession();
  const [factories, taxonomies] = await Promise.all([
    listFactories(
      { status: "approved" },
      { userId: session?.user.id ?? null, role: "buyer" }
    ),
    getGroupedTaxonomies({ viewerRole: "buyer", viewerUserId: session?.user.id ?? null }),
  ]);

  return (
    <BuyerDiscoverClient
      initialFactories={factories}
      sectors={taxonomies.sectors.map((t) => t.label)}
      certifications={taxonomies.certifications.map((t) => t.label)}
    />
  );
}
