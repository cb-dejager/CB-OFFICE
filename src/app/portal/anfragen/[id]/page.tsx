import { ApplicationDetail } from "@/components/portal/views-applications";

export const metadata = { title: "Anfrage" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <ApplicationDetail id={(await params).id} />;
}
