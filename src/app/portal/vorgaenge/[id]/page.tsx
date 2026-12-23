import { CaseDetail } from "@/components/portal/views-cases";

export const metadata = { title: "Vorgang" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <CaseDetail id={(await params).id} />;
}
