
import mongoose from "mongoose";
import { connect, disconnect, loadEnv } from "./lib/connect";
import { ensureEventSetup, getConfig } from "../src/server/services/event";

const NEW_ADMIN_LIMIT = 10;

async function main() {
  loadEnv();
  await connect();

  console.log("Database connected successfully.");

  const { event } = await ensureEventSetup({
    withHistoricalDrafts: false,
  });

  const config = await getConfig(event._id);

  console.log("Database:", mongoose.connection.name);
  console.log("Event:", event.shortName);
  console.log("Current admin limit:", config.maxLimitedAdmins);

  const db = mongoose.connection.db;

  if (!db) {
    throw new Error("Database connection not available.");
  }

  const collections = await db.listCollections().toArray();

  const matches: {
    collection: string;
    id: mongoose.Types.ObjectId;
  }[] = [];

  for (const item of collections) {
    if (item.type !== "collection") continue;

    const documents = await db.collection(item.name)
      .find({
        eventId: event._id,
        maxLimitedAdmins: { $exists: true },
      })
      .project({ _id: 1 })
      .limit(2)
      .toArray();

    for (const doc of documents) {
      matches.push({
        collection: item.name,
        id: doc._id,
      });
    }
  }

  if (matches.length !== 1) {
    throw new Error(
      `Expected one event configuration, found ${matches.length}. ` +
      "No database changes made."
    );
  }

  const target = matches[0];

  const result = await db.collection(target.collection)
    .updateOne(
      {
        _id: target.id,
        eventId: event._id,
        maxLimitedAdmins: config.maxLimitedAdmins,
      },
      {
        $set: {
          maxLimitedAdmins: NEW_ADMIN_LIMIT,
          updatedAt: new Date(),
        },
        $inc: {
          version: 1,
        },
      }
    );

  if (result.matchedCount !== 1) {
    throw new Error("Configuration changed. Run the script again.");
  }

  const updated = await db.collection(target.collection)
    .findOne({ _id: target.id });

  console.log("\n====================================");
  console.log("ADMIN LIMIT UPDATED");
  console.log("====================================");
  console.log("Collection:", target.collection);
  console.log("Previous limit:", config.maxLimitedAdmins);
  console.log("New limit:", updated?.maxLimitedAdmins);
  console.log("====================================");
}

main()
  .catch((error) => {
    console.error(
      "Update failed:",
      error instanceof Error ? error.message : error
    );

    process.exitCode = 1;
  })
  .finally(() => disconnect());
