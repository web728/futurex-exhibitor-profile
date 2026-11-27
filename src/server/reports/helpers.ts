export { badgeCap, centisToKwString, type FurnitureTotals, type PowerTotals } from "@/lib/calc";
import { fasciaNonSpaceLength } from "@/lib/text";

export function fasciaNonSpaceLengthSafe(s: string): number {
  return fasciaNonSpaceLength(s ?? "");
}
