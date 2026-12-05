import type { Scheme } from "@/lib/constants";

/** Booking eligibility is determined from the saved allocation, never from a client selection. */
export function canDownloadShellSpecifications(scheme: Scheme | null | undefined): boolean {
  return scheme === "indoor_shell";
}
