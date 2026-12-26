import { PaperlessArchive } from "@/components/paperless/paperless-archive";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Archief | CollaBrains PostAI",
  robots: { index: false, follow: false },
};

export default function ArchivePage() {
  return <PaperlessArchive />;
}
