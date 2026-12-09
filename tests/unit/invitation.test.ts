import { describe, expect, it } from "vitest";
import { canDownloadShellSpecifications } from "@/lib/download-resources";
import { containLogo, invitationFilename, LOGO_BOX } from "@/lib/invitation";

describe("personalized invitation", () => {
  it("uses the first company word and a safe PNG filename", () => {
    expect(invitationFilename("  Tata Steel Ltd  ")).toBe("OMI2027_TATA_Invitation.png");
    expect(invitationFilename("A/B Mining")).toBe("OMI2027_A_B_Invitation.png");
    expect(invitationFilename("")).toBe("OMI2027_COMPANY_Invitation.png");
  });
  it("restricts shell specifications to allocated shell bookings", () => {
    expect(canDownloadShellSpecifications("indoor_shell")).toBe(true);
    expect(canDownloadShellSpecifications("indoor_bare")).toBe(false);
    expect(canDownloadShellSpecifications("outdoor_bare")).toBe(false);
    expect(canDownloadShellSpecifications(null)).toBe(false);
    expect(canDownloadShellSpecifications(undefined)).toBe(false);
  });
  it("centres logos without distorting them", () => {
    for (const [w, h] of [[800, 200], [200, 800], [500, 500]]) {
      const box = containLogo(w, h);
      expect(box.width / box.height).toBeCloseTo(w / h);
      expect(box.width).toBeLessThanOrEqual(LOGO_BOX.width);
      expect(box.height).toBeLessThanOrEqual(LOGO_BOX.height);
      expect(box.x + box.width / 2).toBeCloseTo(LOGO_BOX.x + LOGO_BOX.width / 2);
      expect(box.y + box.height / 2).toBeCloseTo(LOGO_BOX.y + LOGO_BOX.height / 2);
    }
    expect(() => containLogo(0, 200)).toThrow();
  });
});
