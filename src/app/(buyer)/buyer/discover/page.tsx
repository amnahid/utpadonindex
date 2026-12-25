import { getCurrentSession } from "@/lib/auth";
import { listFactories } from "@/lib/data/repository";
import { BuyerDiscoverClient } from "@/components/buyer/BuyerDiscoverClient";

export default async function BuyerDiscoverPage() {
  const session = await getCurrentSession();
  const factories = await listFactories(
    { status: "approved" },
    { userId: session?.user.id ?? null, role: "buyer" }
  );
  return <BuyerDiscoverClient initialFactories={factories} />;
}
