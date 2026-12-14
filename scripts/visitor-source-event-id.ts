import mongoose from "mongoose";
import { loadEnv } from "./lib/connect";
import { Event } from "../src/server/models";
async function main() {
  loadEnv();
  if (!process.env.MONGODB_URI) throw new Error("MONGODB_URI is not configured.");
  await mongoose.connect(process.env.MONGODB_URI, { autoIndex: false, serverSelectionTimeoutMS: 10000 });
  const event = await Event.findOne({ isCurrent: true }).lean();
  if (!event) throw new Error("No current event.");
  console.log(`FUTUREX_VISITOR_SOURCE_EVENT_ID=${event._id}`);
  console.log(`Current event: ${event.name}`);
}
main().catch(() => { console.error("Could not read current event. Check database configuration."); process.exitCode = 1; }).finally(() => mongoose.disconnect());
