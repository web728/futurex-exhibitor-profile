import Link from "next/link";
import { buttonVariants } from "@/components/ui";

export default function NotFoundPage() {
  return <main className="mx-auto max-w-xl space-y-4 px-4 py-12">
    <h1 className="text-xl font-bold">Page or record not available</h1>
    <p className="text-sm text-steel">The link may be outdated, the record may have been deleted, or it may not be available to your account.</p>
    <div className="flex flex-wrap gap-2"><Link href="/portal" className={buttonVariants({ variant: "dark" })}>Exhibitor dashboard</Link><Link href="/admin/exhibitors" className={buttonVariants({ variant: "outline" })}>Exhibitor management</Link></div>
  </main>;
}
