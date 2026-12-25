
"use client";

import {
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";

interface DownloadFormProps {
  action: string;
  className?: string;
  children: ReactNode;
}

function getFilename(
  disposition: string | null,
): string {
  if (!disposition) {
    return "download";
  }

  const encoded = disposition.match(
    /filename\*=UTF-8''([^;]+)/i,
  );

  if (encoded?.[1]) {
    try {
      return decodeURIComponent(encoded[1]);
    } catch {
      // Fall back to the regular filename.
    }
  }

  const regular = disposition.match(
    /filename="([^"]+)"/i,
  );

  return regular?.[1] || "download";
}

export function DownloadForm({
  action,
  className,
  children,
}: DownloadFormProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const busy = useRef(false);

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();

    if (busy.current) return;

    const form = event.currentTarget;

    const submitter = (
      event.nativeEvent as SubmitEvent
    ).submitter;

    const formData = new FormData(form);

    // FormData(form) does not automatically include
    // the clicked submit button.
    if (
      submitter instanceof HTMLButtonElement ||
      submitter instanceof HTMLInputElement
    ) {
      if (submitter.name) {
        formData.set(
          submitter.name,
          submitter.value,
        );
      }
    }

    busy.current = true;
    setLoading(true);
    setError("");
    setNotice("");

    try {
      const url = new URL(
        action,
        window.location.origin,
      );

      if (
        url.origin !== window.location.origin
      ) {
        throw new Error(
          "Invalid download destination.",
        );
      }

      const response = await fetch(url, {
        method: "POST",
        body: formData,
        credentials: "same-origin",
        mode: "same-origin",
        referrerPolicy: "same-origin",
        cache: "no-store",
        redirect: "error",
      });

      if (!response.ok) {
        let message =
          `Download failed (${response.status}). Please try again.`;

        try {
          const data = await response.json();

          if (
            typeof data.error === "string"
          ) {
            message = data.error;
          }
        } catch {
          // Keep the default error message.
        }

        throw new Error(message);
      }

      const contentType =
        response.headers.get("content-type") ??
        "";

      const disposition =
        response.headers.get(
          "content-disposition",
        );

      if (
        !disposition ||
        contentType.includes("application/json") ||
        contentType.includes("text/html")
      ) {
        throw new Error(
          "The server did not return a downloadable file. Please sign in again and retry.",
        );
      }

      const blob = await response.blob();

      const filename = getFilename(
        disposition,
      ).replace(/[\\/]/g, "_");

      const objectUrl =
        URL.createObjectURL(blob);

      const link =
        document.createElement("a");

      link.href = objectUrl;
      link.download = filename;
      link.style.display = "none";

      document.body.appendChild(link);
      link.click();
      link.remove();
      const exported = response.headers.get("X-Media-Exported");
      const unavailable = Number(response.headers.get("X-Media-Unavailable") ?? "0");
      if (unavailable > 0) setNotice(`Downloaded ${exported ?? "available"} files. ${unavailable} files were unavailable. Open missing-files.csv in the ZIP for details.`);
      else if (exported === "0") setNotice("No eligible submitted media files were found. The ZIP includes an export summary.");


      window.setTimeout(() => {
        URL.revokeObjectURL(objectUrl);
      }, 30_000);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to download the file. Please try again.",
      );
    } finally {
      busy.current = false;
      setLoading(false);
    }
  }

  return (
    <form
      method="post"
      action={action}
      className={className}
      onSubmit={handleSubmit}
      aria-busy={loading}
    >
      <fieldset
        disabled={loading}
        className="min-w-0 space-y-4"
      >
        {children}
      </fieldset>

      {loading && (
        <p
          role="status"
          className="flex items-center gap-2 text-xs font-medium text-steel"
        >
          <span
            aria-hidden="true"
            className="size-3.5 shrink-0 animate-spin rounded-full border-2 border-steel border-t-transparent"
          />

          Preparing your download...
        </p>
      )}

      {notice && <div role="status" className="rounded-[3px] border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-900">{notice}</div>}

      {error && (
        <div
          role="alert"
          className="rounded-[3px] border border-red-200 bg-red-50 px-3 py-2 text-xs leading-relaxed text-red-700"
        >
          {error}
        </div>
      )}
    </form>
  );
}
