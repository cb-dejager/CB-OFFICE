import { UploadPreview } from "@/components/postal/upload-preview";
import { UUID_RE } from "@/lib/validation";

export default async function UploadPage({ searchParams }: { searchParams: Promise<{ draft?: string }> }) {
  const { draft } = await searchParams;
  return <UploadPreview initialDraftId={typeof draft === "string" && UUID_RE.test(draft) ? draft : undefined} />;
}
