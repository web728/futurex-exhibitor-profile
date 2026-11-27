
import { connect, disconnect, loadEnv } from "./lib/connect";
import { User, Outbox } from "../src/server/models";
import { ensureEventSetup, getConfig } from "../src/server/services/event";
import {
  createAdmin,
  createExhibitorAccount,
  setTemporaryPassword,
} from "../src/server/services/accounts";
import type { Actor } from "../src/server/actor";

// NORMAL ADMIN ACCOUNTS
const ADMINS = [
  {
    name: "Namit Sir",
    email: "namit.admin@futurex.com",
  },
  {
    name: "Khushboo",
    email: "khushboo.admin@futurex.com",
  },
  {
    name: "Soumo",
    email: "soumo.admin@futurex.com",
  },
];

// EXHIBITOR ACCOUNTS
const EXHIBITORS = [
  {
    name: "Soumo",
    company: "Soumo Enterprises",
    email: "soumoroy24@gmail.com",
  },
  {
    name: "Khushboo",
    company: "Khushboo Enterprises",
    email: "ks906614@gmail.com",
  },
  {
    name: "Namit",
    company: "Namit Enterprises",
    email: "namit.exhibitor@example.com",
  },
];

async function main() {
  loadEnv();

  // Disable inline email delivery for this script.
  process.env.OUTBOX_INLINE = "false";

  await connect();

  console.log("\nDatabase connected successfully.");

  const superUser = await User.findOne({
    email: "super.admin@futurex.com",
    role: "super_admin",
    status: "active",
  }).lean();

  if (!superUser) {
    throw new Error("Active Super Admin account not found.");
  }

  const { event } = await ensureEventSetup({
    withHistoricalDrafts: false,
  });

  const actor: Actor = {
    userId: superUser._id.toString(),
    role: "super_admin",
    email: superUser.email,
    name: superUser.name,
    eventId: event._id.toString(),
    companyId: null,
  };

  const config = await getConfig(event._id);

  const adminCount = await User.countDocuments({
    role: "admin",
    status: { $ne: "deactivated" },
  });

  let requiredAdmins = 0;

  for (const admin of ADMINS) {
    if (!(await User.exists({ email: admin.email }))) {
      requiredAdmins++;
    }
  }

  if (adminCount + requiredAdmins > config.maxLimitedAdmins) {
    throw new Error(
      `Admin limit reached. Current: ${adminCount}, ` +
      `New required: ${requiredAdmins}, ` +
      `Maximum: ${config.maxLimitedAdmins}. ` +
      `Increase the limit in Super Admin Settings.`
    );
  }

  console.log("\n========================================");
  console.log("FUTUREX EXHIBITOR CONNECT");
  console.log("ACCOUNT CREATION");
  console.log("========================================");

  // CREATE NORMAL ADMINS
  for (const admin of ADMINS) {
    const existing = await User.exists({
      email: admin.email,
    });

    if (existing) {
      console.log(`SKIPPED: ${admin.email} already exists.`);
      continue;
    }

    const account = await createAdmin(actor, {
      email: admin.email,
      name: admin.name,
      role: "admin",
    });

    const password = await setTemporaryPassword(
      actor,
      account.userId
    );

    // Skip unused email invitation.
    await Outbox.updateMany(
      {
        userId: account.userId,
        template: "invite",
        status: "pending",
      },
      {
        $set: {
          status: "skipped",
          lastError: "Activated using temporary password.",
        },
      }
    );

    console.log("\n----------------------------------------");
    console.log("ROLE     : NORMAL ADMIN");
    console.log(`NAME     : ${admin.name}`);
    console.log(`EMAIL    : ${admin.email}`);
    console.log(`PASSWORD : ${password}`);
    console.log("STATUS   : ACTIVE");
    console.log("----------------------------------------");
  }

  // CREATE EXHIBITORS
  for (const exhibitor of EXHIBITORS) {
    const existing = await User.exists({
      email: exhibitor.email,
    });

    if (existing) {
      console.log(`SKIPPED: ${exhibitor.email} already exists.`);
      continue;
    }

    const account = await createExhibitorAccount(
      actor,
      {
        email: exhibitor.email,
        companyName: exhibitor.company,
        contactName: exhibitor.name,
      },
      {
        sendInvite: false,
      }
    );

    const password = await setTemporaryPassword(
      actor,
      account.userId
    );

    console.log("\n----------------------------------------");
    console.log("ROLE     : EXHIBITOR");
    console.log(`NAME     : ${exhibitor.name}`);
    console.log(`COMPANY  : ${exhibitor.company}`);
    console.log(`EMAIL    : ${exhibitor.email}`);
    console.log(`PASSWORD : ${password}`);
    console.log("STATUS   : ACTIVE");
    console.log("----------------------------------------");
  }

  console.log("\nAccount creation completed.");

  console.log(
    "Login URL: https://futurex-exhibitor-profile.vercel.app"
  );
}

main()
  .catch((error) => {
    console.error(
      "Account creation failed:",
      error instanceof Error ? error.message : error
    );

    process.exitCode = 1;
  })
  .finally(() => disconnect());
