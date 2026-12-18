import type { ClearanceDoc } from "@/server/models";
import type { SubmissionStatus } from "@/lib/constants";

type ClearanceState = Pick<ClearanceDoc, "fullPayment" | "paymentReview" | "possessionWithdrawnAt" | "exitReleased" | "organizerDues" | "contractorDues" | "bonafideReleased">;
type PossessionState = { status?: SubmissionStatus; review?: { at?: Date | null } | null };

/** An old possession approval cannot become valid again just because payment is re-confirmed. */
export function possessionIsApproved(clearance: ClearanceState | null | undefined, possession: PossessionState | null | undefined) {
  if (!clearance?.fullPayment?.value || possession?.status !== "approved" || !possession.review?.at) return false;
  return !clearance.possessionWithdrawnAt || new Date(possession.review.at).getTime() > new Date(clearance.possessionWithdrawnAt).getTime();
}

export function exitIsReleased(clearance: ClearanceState | null | undefined) {
  return !!(clearance?.exitReleased?.value && clearance.organizerDues?.value && (clearance.contractorDues?.value || clearance.contractorDues?.notApplicable));
}

export function clearanceSummary(clearance: ClearanceState | null | undefined, possession: PossessionState | null | undefined) {
  const payment = !!clearance?.fullPayment?.value;
  const possessionApproved = possessionIsApproved(clearance, possession);
  const bonafide = payment && !!clearance?.bonafideReleased?.value;
  const organizerDues = !!clearance?.organizerDues?.value;
  const contractorDues = !!(clearance?.contractorDues?.value || clearance?.contractorDues?.notApplicable);
  const exitReleased = exitIsReleased(clearance);
  const paymentWithdrawn = !payment && !!clearance?.fullPayment?.at && !clearance?.paymentReview;
  return { payment, possessionApproved, bonafide, organizerDues, contractorDues, exitReleased, paymentWithdrawn,
    paymentLabel: payment ? "Payment approved" : clearance?.paymentReview?.status === "verified" ? "Payment awaiting final approval" : clearance?.paymentReview?.status === "requested" ? "Payment verification pending" : paymentWithdrawn ? "Payment approval withdrawn" : "Payment not confirmed",
    allCleared: payment && possessionApproved && bonafide && organizerDues && contractorDues && exitReleased,
  };
}
