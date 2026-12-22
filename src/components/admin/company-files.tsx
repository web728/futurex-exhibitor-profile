import { Download, ExternalLink, FileText, Film } from "lucide-react";
import type { AdminAsset } from "@/server/services/admin-assets";
import { Badge, Card, CardBody, CardHeader, buttonVariants } from "@/components/ui";

const labels: Record<AdminAsset["kind"], string> = {
  logo: "Company logo", brochure: "Brochure", video: "Video", product_photo: "Product photo", design_pdf: "Stall design PDF", catalogue_image: "Catalogue image",
};

export function CompanyFiles({ files, title = "Uploaded Files", olderTruncated = false }: { files: AdminAsset[]; title?: string; olderTruncated?: boolean }) {
  const current = files.filter(file => file.status !== "Not in current form");
  const other = files.filter(file => file.status === "Not in current form");
  const item = (file: AdminAsset) => {
    const url = `/api/assets/${file.id}`;
    const image = file.mime === "image/png" || file.mime === "image/jpeg";
    const Icon = file.mime.startsWith("video/") ? Film : FileText;
    return <li key={file.id} className="flex min-w-0 flex-wrap gap-3 rounded border border-line p-3">
      <div className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded bg-mist">
        {image ? <a href={`${url}?inline=1`} target="_blank" rel="noopener noreferrer" className="block size-full">
          {/* An authenticated image must bypass Next's public image optimizer. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`${url}?inline=1`} alt={file.name} loading="lazy" decoding="async" className="size-full object-contain" />
        </a> : <Icon className="size-7 text-steel" aria-hidden="true" />}
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-xs text-steel">{labels[file.kind]} · {Math.max(1, Math.round(file.size / 1024)).toLocaleString("en-IN")} KB</p>
        <p className="break-all text-sm font-semibold">{file.name}</p>
        <Badge tone={file.status === "Submitted" ? "ok" : file.status === "Draft only" ? "warn" : "neutral"}>{file.status}</Badge>
        <div className="mt-2 flex flex-wrap gap-2">
          <a href={`${url}?inline=1`} target="_blank" rel="noopener noreferrer" className={buttonVariants({ variant: "outline", size: "sm" })}><ExternalLink className="size-3.5" aria-hidden="true" /> View</a>
          <a href={url} className={buttonVariants({ variant: "outline", size: "sm" })}><Download className="size-3.5" aria-hidden="true" /> Download</a>
        </div>
      </div>
    </li>;
  };
  return <Card className="mb-5">
    <CardHeader title={title} description="Submitted files are the files used for review. Draft files have not been submitted." />
    <CardBody className="space-y-4">
      {current.length ? <ul className="grid gap-3 lg:grid-cols-2">{current.map(item)}</ul> : <p className="text-sm text-steel">No files attached to the current forms.</p>}
      {other.length ? <details><summary className="cursor-pointer text-sm font-semibold">Other uploaded / replaced files ({other.length})</summary><p className="my-2 text-xs text-steel">These files are not part of the current submitted or saved draft form. Do not use them for approval.</p><ul className="grid gap-3 lg:grid-cols-2">{other.map(item)}</ul>{olderTruncated ? <p className="mt-2 text-xs text-steel">Showing the 50 most recent other uploads across this company.</p> : null}</details> : null}
    </CardBody>
  </Card>;
}
