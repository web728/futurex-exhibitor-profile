// One initial submission and one optional exhibitor revision. Organizer edits do not
// consume the exhibitor's allowance; marking Not Required counts as a submission.
export const FURNITURE_SUBMISSION_LIMIT = 2;
export const FURNITURE_REVISION_LIMIT_MESSAGE = "Your one-time furniture revision has been used. Further changes must be made by the organizer.";

/** For legacy records without a counter, assume any unaccounted-for revisions were exhibitor submissions. */
export function furnitureSubmissionCount(revision: number, storedCount: number | undefined, organizerEdits = 0): number {
  return Number.isInteger(storedCount) && storedCount! >= 0 ? storedCount! : Math.max(0, revision - organizerEdits);
}

export function furnitureSubmissionsRemaining(count: number): number {
  return Math.max(0, FURNITURE_SUBMISSION_LIMIT - count);
}
