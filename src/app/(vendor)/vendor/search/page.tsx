import { getCurrentSession } from "@/lib/auth";
import { getGroupedTaxonomies, listFactories } from "@/lib/data/repository";
import { VendorSearchClient } from "@/components/vendor/VendorSearchClient";

export default async function VendorSearchPage() {
  const session = await getCurrentSession();
  const [factories, taxonomies] = await Promise.all([
    listFactories(
      { status: "approved" },
      { userId: session?.user.id ?? null, role: "vendor" }
    ),
    getGroupedTaxonomies({ viewerRole: "vendor", viewerUserId: session?.user.id ?? null }),
  ]);

  return (
    <VendorSearchClient
      initialFactories={factories}
      sectors={taxonomies.sectors.map((t) => t.label)}
      clusters={taxonomies.industrial_clusters.map((t) => t.label)}
      vendorNeeds={taxonomies.vendor_needs.map((t) => t.label)}
    />
  );
}
