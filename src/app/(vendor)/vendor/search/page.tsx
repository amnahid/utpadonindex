import { getCurrentSession } from "@/lib/auth";
import { listFactories } from "@/lib/data/repository";
import { VendorSearchClient } from "@/components/vendor/VendorSearchClient";

export default async function VendorSearchPage() {
  const session = await getCurrentSession();
  const factories = await listFactories(
    { status: "approved" },
    { userId: session?.user.id ?? null, role: "vendor" }
  );

  return <VendorSearchClient initialFactories={factories} />;
}
