
import { beforeAll, describe, expect, it } from "vitest";

import {
  AuthToken,
  EventConfig,
  Outbox,
  User,
} from "@/server/models";

import {
  acceptInvite,
  authenticate,
  changePassword,
  createAdmin,
  createExhibitorAccount,
  LoginError,
  requestPasswordReset,
  resendInvite,
  resetPassword,
  revokeInvite,
  setTemporaryPassword,
  setUserActive,
  INVITE_TTL_HOURS,
} from "@/server/services/accounts";

import {
  makeAdmin,
  setupEvent,
} from "../support/factory";

import type { Actor } from "@/server/actor";

let admin: Actor;

/**
 * Read a raw authentication token from the
 * test email outbox.
 */
async function tokenFromOutbox(
  email: string,
  template: "invite" | "reset",
): Promise<string> {
  const message = await Outbox.findOne({
    to: email,
    template,
  })
    .sort({ createdAt: -1 })
    .lean();

  const match =
    /\/(invite|reset-password)\/([A-Za-z0-9_-]+)/.exec(
      message?.text ?? "",
    );

  return match?.[2] ?? "";
}

beforeAll(async () => {
  await setupEvent();

  admin = await makeAdmin("super_admin");
});

// ==============================================
// INVITATION SECURITY
// ==============================================

describe("invitations", () => {
  it("recovers a valid invitation through forgot password without bypassing revocation", async () => {
    const account = await createExhibitorAccount(admin, { email: "recover-invite@example.com", companyName: "Recover Invite Ltd" });
    const raw = await tokenFromOutbox("recover-invite@example.com", "invite");
    await Outbox.updateOne({ to: "recover-invite@example.com", template: "invite" }, { $set: { status: "failed", attempts: 5 } });
    await requestPasswordReset("recover-invite@example.com", "8.8.8.8");
    const recovered = await Outbox.findOne({ to: "recover-invite@example.com", template: "invite" }).lean();
    expect(recovered).toMatchObject({ status: "pending", attempts: 0 });
    expect(await tokenFromOutbox("recover-invite@example.com", "invite")).toBe(raw);
    expect(await Outbox.countDocuments({ to: "recover-invite@example.com" })).toBe(1);
    expect((await User.findById(account.userId).lean())?.status).toBe("invited");
    await revokeInvite(admin, account.userId);
    await Outbox.updateOne({ _id: recovered!._id }, { $set: { status: "failed" } });
    await requestPasswordReset("recover-invite@example.com", "8.8.8.8");
    expect((await Outbox.findById(recovered!._id).lean())?.status).toBe("failed");
    expect(await AuthToken.countDocuments({ userId: account.userId, type: "invite" })).toBe(1);
  });

  it("does not generate an invitation for an account created without sending one", async () => {
    const account = await createExhibitorAccount(admin, { email: "no-invite-recovery@example.com", companyName: "No Invite Ltd" }, { sendInvite: false });
    await requestPasswordReset("no-invite-recovery@example.com", "8.8.4.4");
    expect(await Outbox.countDocuments({ userId: account.userId })).toBe(0);
  });

  it(
    "stores only a hash, expires after 72h, is single use",
    async () => {
      const result =
        await createExhibitorAccount(admin, {
          email: "Invitee@Example.com",
          companyName: "Invitee Ltd",
        });

      const user = await User.findById(
        result.userId,
      ).lean();

      expect(user?.email).toBe(
        "invitee@example.com",
      );

      expect(user?.status).toBe("invited");

      const raw = await tokenFromOutbox(
        "invitee@example.com",
        "invite",
      );

      expect(raw.length).toBeGreaterThan(30);

      const stored = await AuthToken.findOne({
        userId: result.userId,
        type: "invite",
      }).lean();

      expect(stored).not.toBeNull();

      expect(stored?.tokenHash)
        .not.toContain(raw);

      const hours =
        (
          stored!.expiresAt.getTime() -
          stored!.createdAt.getTime()
        ) / 3600_000;

      expect(Math.round(hours)).toBe(
        INVITE_TTL_HOURS,
      );

      await expect(
        acceptInvite(raw, "short"),
      ).rejects.toThrow();

      await acceptInvite(
        raw,
        "Str0ng-Passw0rd!",
      );

      await expect(
        acceptInvite(
          raw,
          "An0ther-Passw0rd",
        ),
      ).rejects.toThrow(
        /invalid or has expired/,
      );

      const updated = await User.findById(
        result.userId,
      ).lean();

      expect(updated?.status).toBe("active");

      const login = await authenticate(
        "invitee@example.com",
        "Str0ng-Passw0rd!",
        "1.1.1.1",
      );

      expect(login.role).toBe("exhibitor");
    },
  );

  it(
    "expired and revoked invites are rejected; resend issues a new token and revokes the old",
    async () => {
      const result =
        await createExhibitorAccount(admin, {
          email: "expire@example.com",
          companyName: "Expire Ltd",
        });

      const first = await tokenFromOutbox(
        "expire@example.com",
        "invite",
      );

      await resendInvite(
        admin,
        result.userId,
      );

      const second = await tokenFromOutbox(
        "expire@example.com",
        "invite",
      );

      expect(second).not.toBe(first);

      await expect(
        acceptInvite(
          first,
          "Str0ng-Passw0rd!",
        ),
      ).rejects.toThrow();

      await AuthToken.updateMany(
        {
          userId: result.userId,
          revokedAt: null,
        },
        {
          $set: {
            expiresAt: new Date(
              Date.now() - 1000,
            ),
          },
        },
      );

      await expect(
        acceptInvite(
          second,
          "Str0ng-Passw0rd!",
        ),
      ).rejects.toThrow();

      await resendInvite(
        admin,
        result.userId,
      );

      const third = await tokenFromOutbox(
        "expire@example.com",
        "invite",
      );

      await revokeInvite(
        admin,
        result.userId,
      );

      await expect(
        acceptInvite(
          third,
          "Str0ng-Passw0rd!",
        ),
      ).rejects.toThrow();
    },
  );
});

// ==============================================
// LOGIN AND ACCOUNT SECURITY
// ==============================================

describe(
  "login, lockout, reset, deactivation",
  () => {
    it(
      "rejects wrong passwords and locks after repeated failures",
      async () => {
        await createExhibitorAccount(admin, {
          email: "lock@example.com",
          companyName: "Lock Ltd",
        });

        await acceptInvite(
          await tokenFromOutbox(
            "lock@example.com",
            "invite",
          ),
          "Correct-Passw0rd",
        );

        for (let i = 0; i < 9; i++) {
          await expect(
            authenticate(
              "lock@example.com",
              "wrong-pass-1",
              `10.0.0.${i}`,
            ),
          ).rejects.toBeInstanceOf(
            LoginError,
          );
        }

        await expect(
          authenticate(
            "lock@example.com",
            "wrong-pass-1",
            "10.0.1.1",
          ),
        ).rejects.toMatchObject({
          reason: "locked",
        });

        await expect(
          authenticate(
            "lock@example.com",
            "Correct-Passw0rd",
            "10.0.1.2",
          ),
        ).rejects.toMatchObject({
          reason: "locked",
        });
      },
      120_000,
    );

    it(
      "rate limits repeated attempts from the same email+IP",
      async () => {
        let limited = false;

        for (let i = 0; i < 12; i++) {
          try {
            await authenticate(
              "nobody@example.com",
              "whatever-1",
              "9.9.9.9",
            );
          } catch (error) {
            if (
              error instanceof LoginError &&
              error.reason === "rate_limited"
            ) {
              limited = true;
            }
          }
        }

        expect(limited).toBe(true);
      },
      120_000,
    );

    it(
      "password reset is generic for unknown emails and single-use",
      async () => {
        await requestPasswordReset(
          "unknown@example.com",
          "2.2.2.2",
        );

        expect(
          await Outbox.countDocuments({
            to: "unknown@example.com",
          }),
        ).toBe(0);

        await createExhibitorAccount(admin, {
          email: "reset@example.com",
          companyName: "Reset Ltd",
        });

        await acceptInvite(
          await tokenFromOutbox(
            "reset@example.com",
            "invite",
          ),
          "Old-Passw0rd-1",
        );

        const before = await User.findOne({
          email: "reset@example.com",
        }).lean();

        await requestPasswordReset(
          "reset@example.com",
          "2.2.2.3",
        );

        const raw = await tokenFromOutbox(
          "reset@example.com",
          "reset",
        );
        // Parallel requests must reuse the valid token, not invalidate the email in flight.
        await Promise.all([requestPasswordReset("reset@example.com", "2.2.2.3"), requestPasswordReset("reset@example.com", "2.2.2.3")]);
        expect(await AuthToken.countDocuments({ userId: before!._id, type: "reset" })).toBe(1);
        expect(await tokenFromOutbox("reset@example.com", "reset")).toBe(raw);


        await resetPassword(
          raw,
          "New-Passw0rd-22",
        );

        await expect(
          resetPassword(
            raw,
            "Other-Passw0rd-3",
          ),
        ).rejects.toThrow();

        const after = await User.findOne({
          email: "reset@example.com",
        }).lean();

        expect(after!.sessionVersion).toBe(
          before!.sessionVersion + 1,
        );

        await expect(
          authenticate(
            "reset@example.com",
            "Old-Passw0rd-1",
            "3.3.3.3",
          ),
        ).rejects.toBeInstanceOf(
          LoginError,
        );

        const login = await authenticate(
          "reset@example.com",
          "New-Passw0rd-22",
          "3.3.3.4",
        );

        expect(login.email).toBe(
          "reset@example.com",
        );
      },
    );

    it(
      "temporary password forces change; changing password revokes sessions",
      async () => {
        const result =
          await createExhibitorAccount(
            admin,
            {
              email: "temp@example.com",
              companyName: "Temp Ltd",
            },
            {
              sendInvite: false,
            },
          );

        const temporaryPassword =
          await setTemporaryPassword(
            admin,
            result.userId,
          );

        let user = await User.findById(
          result.userId,
        ).lean();

        expect(user?.mustChangePassword)
          .toBe(true);

        expect(user?.status).toBe("active");

        const login = await authenticate(
          "temp@example.com",
          temporaryPassword,
          "4.4.4.4",
        );

        const actor: Actor = {
          userId: login.id,
          role: "exhibitor",
          email: login.email,
          name: login.name,
          eventId: admin.eventId,
          companyId: result.companyId,
        };

        await changePassword(
          actor,
          temporaryPassword,
          "Brand-New-Passw0rd",
        );

        user = await User.findById(
          result.userId,
        ).lean();

        expect(user?.mustChangePassword)
          .toBe(false);

        expect(user!.sessionVersion)
          .toBeGreaterThan(login.sv);
      },
    );

    it(
      "deactivation revokes sessions and blocks login; only super admin can deactivate",
      async () => {
        const result =
          await createExhibitorAccount(
            admin,
            {
              email: "deact@example.com",
              companyName: "Deact Ltd",
            },
          );

        await acceptInvite(
          await tokenFromOutbox(
            "deact@example.com",
            "invite",
          ),
          "Quiet-Harbour-71",
        );

        const login = await authenticate(
          "deact@example.com",
          "Quiet-Harbour-71",
          "5.5.5.5",
        );

        const limited =
          await makeAdmin("admin");

        await expect(
          setUserActive(
            limited,
            result.userId,
            false,
          ),
        ).rejects.toThrow(/super admin/);

        await setUserActive(
          admin,
          result.userId,
          false,
        );

        const user = await User.findById(
          result.userId,
        ).lean();

        expect(user?.status).toBe(
          "deactivated",
        );

        expect(user!.sessionVersion)
          .toBeGreaterThan(login.sv);

        await expect(
          authenticate(
            "deact@example.com",
            "Quiet-Harbour-71",
            "5.5.5.6",
          ),
        ).rejects.toBeInstanceOf(
          LoginError,
        );
      },
    );

    // ==========================================
    // CONFIGURABLE LIMITED ADMIN CAP
    // ==========================================

    it(
      "enforces the limited admin cap",
      async () => {
        const config =
          await EventConfig.findOne({
            eventId: admin.eventId,
          })
            .sort({ version: -1 })
            .lean();

        expect(config).not.toBeNull();

        const limit =
          config!.maxLimitedAdmins;

        expect(
          Number.isInteger(limit),
        ).toBe(true);

        expect(limit).toBeGreaterThan(0);

       const filter = {
  role: "admin",
  status: {
    $ne: "deactivated",
  },
} as const;

        const existing =
          await User.countDocuments(
            filter,
          );

        expect(existing)
          .toBeLessThanOrEqual(limit);

        // Fill all available limited-admin slots.
        for (
          let i = existing;
          i < limit;
          i++
        ) {
          await createAdmin(admin, {
            email: `cap${i}@example.com`,
            name: `Cap ${i}`,
            role: "admin",
          });
        }

        expect(
          await User.countDocuments(
            filter,
          ),
        ).toBe(limit);

        // Creation beyond the configured limit
        // must be rejected.
        await expect(
          createAdmin(admin, {
            email: "cap-over@example.com",
            name: "Over",
            role: "admin",
          }),
        ).rejects.toThrow(/limit/i);

        // Verify that the rejected request did
        // not create another administrator.
        expect(
          await User.countDocuments(
            filter,
          ),
        ).toBe(limit);
      },
      120_000,
    );
  },
);
