import { getCurrentSession } from "@/lib/auth";
import { listUnlockedContacts } from "@/lib/data/repository";
import { UnlocksTableClient } from "@/components/vendor/UnlocksTableClient";

export default async function VendorUnlocksPage() {
  const session = await getCurrentSession();
  const unlocks = session ? await listUnlockedContacts(session.user.id) : [];
  return <UnlocksTableClient unlocks={unlocks} />;
}
