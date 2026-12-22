"use client";

import { useCallback, useEffect, useState } from "react";
import { Download } from "lucide-react";
import { OriginalPreview } from "@/components/postal/original-preview";
import { Button } from "@/components/ui";
import { Modal } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import { useI18n } from "@/i18n/provider";
import { apiFile, describeError } from "@/lib/api-client";

export function OrderOriginalPreviewModal({
  open,
  onClose,
  title,
  apiPath,
  fileName,
  canDownload = true,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  apiPath: string;
  fileName: string;
  canDownload?: boolean;
}) {
  const { t } = useI18n();
  const toast = useToast();
  const [loaded, setLoaded] = useState<{ apiPath: string; file: File } | null>(null);
  const [failure, setFailure] = useState<{ apiPath: string; message: string } | null>(null);
  const onPageRendered = useCallback(() => {}, []);
  const file = canDownload && loaded?.apiPath === apiPath ? loaded.file : null;
  const error = open && !canDownload
    ? t("orders.originalPending")
    : failure?.apiPath === apiPath ? failure.message : "";
  const loading = open && canDownload && !file && !error;

  useEffect(() => {
    if (!open || !canDownload) return;
    let active = true;
    apiFile(apiPath)
      .then(({ blob, filename }) => {
        if (!active) return;
        setLoaded({ apiPath, file: new File([blob], filename || fileName, { type: "application/pdf" }) });
        setFailure(null);
      })
      .catch((err: unknown) => {
        if (active) setFailure({ apiPath, message: describeError(err, t) });
      });
    return () => { active = false; };
  }, [apiPath, canDownload, fileName, open, t]);

  function download() {
    if (!file) return;
    const url = URL.createObjectURL(file);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = file.name;
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    toast.success(t("admin.pdfDone"));
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      description={t("orders.originalPreviewNote")}
      size="lg"
      footer={<>
        <Button variant="outline" onClick={onClose}>{t("common.close")}</Button>
        {canDownload && <Button disabled={!file || loading} onClick={download} icon={<Download className="size-4" aria-hidden />}>{t("admin.downloadPdf")}</Button>}
      </>}
    >
      {loading && <p role="status" className="py-6 text-center text-sm text-mute">{t("common.loading")}</p>}
      {error && <p role="alert" className="rounded-xl bg-amber-50 p-4 text-sm leading-relaxed text-amber-950">{error}</p>}
      {file && <OriginalPreview file={file} onPageRendered={onPageRendered} />}
    </Modal>
  );
}
