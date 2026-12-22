"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Alert, Button, buttonVariants } from "@/components/ui";

export default function PageError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const path = usePathname();
  const home = path.startsWith("/admin") ? "/admin" : path.startsWith("/portal") ? "/portal" : "/login";
  return <main className="mx-auto max-w-xl space-y-4 px-4 py-12">
    <h1 className="text-xl font-bold">This page could not be loaded</h1>
    <Alert tone="warn">A request did not complete successfully. If you were saving or deleting a record, check its current status before repeating the operation. If the portal was recently updated, reload the page to get the latest version. Your session may need to be renewed.</Alert>
    {error.digest ? <p className="break-all text-xs text-steel">Support reference: {error.digest}</p> : null}
    <div className="flex flex-wrap gap-2"><Button onClick={() => window.location.reload()}>Reload page</Button><Button variant="outline" onClick={reset}>Try again</Button><Link href={home} className={buttonVariants({ variant: "outline" })}>Back to dashboard</Link></div>
  </main>;
}
