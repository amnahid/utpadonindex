import { getCurrentSession } from "@/lib/auth";
import { getWalletAndTransactions } from "@/lib/data/repository";
import { VendorBillingClient } from "@/components/vendor/VendorBillingClient";

export default async function VendorBillingPage() {
  const session = await getCurrentSession();
  const data = session
    ? await getWalletAndTransactions(session.user.id)
    : {
        wallet: { user_id: "", balance: 0, subscription_tier: "free", subscription_expires_at: null, updated_at: "" },
        transactions: [],
      };

  return <VendorBillingClient wallet={data.wallet} transactions={data.transactions} />;
}
