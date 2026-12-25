import { listPayouts } from "@/lib/data/repository";
import { PayoutsClient } from "@/components/admin/PayoutsClient";

export default async function AdminPayoutsPage() {
  const payouts = await listPayouts();
  return <PayoutsClient initialPayouts={payouts} />;
}
