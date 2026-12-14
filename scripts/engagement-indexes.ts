/** Create ONLY new engagement indexes before enabling the feature on production. */
import mongoose from "mongoose";
import { loadEnv } from "./lib/connect";
import { Visitor, Interaction, VisitMeeting, MatchVector, WhatsAppReceipt, LeadFollowup, EngagementMessage } from "../src/server/models";
async function main() {
  loadEnv();
  if (!process.env.MONGODB_URI) throw new Error("MONGODB_URI is not configured.");
  await mongoose.connect(process.env.MONGODB_URI, { autoIndex: false, serverSelectionTimeoutMS: 10000 });
  for (const model of [Visitor, Interaction, VisitMeeting, MatchVector, WhatsAppReceipt, LeadFollowup, EngagementMessage]) {
    await model.createIndexes();
    console.log(`Indexes ready: ${model.modelName}`);
  }
}
main().catch((err: unknown) => { console.error(err instanceof Error ? err.message : "Index setup failed."); process.exitCode = 1; }).finally(() => mongoose.disconnect());
