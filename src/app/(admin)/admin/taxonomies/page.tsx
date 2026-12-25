import { listTaxonomyOptions } from "@/lib/data/repository";
import { TaxonomiesClient } from "@/components/admin/TaxonomiesClient";

export default async function AdminTaxonomiesPage() {
  const options = await listTaxonomyOptions({ viewerRole: "admin" });
  return <TaxonomiesClient initialOptions={options} />;
}
