import dotenv from "dotenv";
import { existsSync, statSync } from "node:fs";
import mongoose from "mongoose";
import { pathToFileURL } from "node:url";

import {
  convertLegacyExpense,
  convertLegacyTrip,
  expenseMigrationTotals,
  expenseLegacyTotals,
  tripLegacyTotals,
  tripMigrationTotals,
} from "../lib/nprMigration.ts";

dotenv.config();

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);
const VERSION_FIELD = "_moneyMinorUnitsVersion";

function databaseFromUri(uri: string) {
  const parsed = new URL(uri);
  const database = decodeURIComponent(parsed.pathname.replace(/^\//, ""));
  if (!LOCAL_HOSTS.has(parsed.hostname)) {
    throw new Error("Migration is restricted to a local MongoDB server; remote hosts are refused.");
  }
  if (!database.endsWith("_migration_test")) {
    throw new Error('Use a restored local copy whose database name ends in "_migration_test".');
  }
  return database;
}

function printReport(trips: Record<string, unknown>[], expenses: Record<string, unknown>[]) {
  console.log(JSON.stringify({
    pendingTrips: trips.length,
    pendingExpenses: expenses.length,
    beforeRupees: {
      trips: tripLegacyTotals(trips),
      expenses: expenseLegacyTotals(expenses),
    },
    afterPaisa: {
      trips: tripMigrationTotals(trips),
      expenses: expenseMigrationTotals(expenses),
    },
    note: "Settlements are stored as isSettled flags on split rows; there is no separate payment amount collection.",
  }, null, 2));
}

async function main(args: string[]) {
  const apply = args.includes("--apply");
  if (!apply && !args.includes("--dry-run")) {
    throw new Error("Choose --dry-run or --apply.");
  }
  if (apply && !args.includes("--backup-confirmed")) {
    throw new Error("Take and verify a database backup first, then pass --backup-confirmed.");
  }
  if (apply) {
    const backupArchive = process.env.MIGRATION_BACKUP_ARCHIVE;
    const backupStat = backupArchive && existsSync(backupArchive) ? statSync(backupArchive) : null;
    if (!backupStat?.isFile() || backupStat.size === 0) {
      throw new Error("Set MIGRATION_BACKUP_ARCHIVE to an existing, non-empty mongodump archive before applying.");
    }
  }

  const uri = process.env.MIGRATION_MONGODB_URI;
  if (!uri) throw new Error("Set MIGRATION_MONGODB_URI to the restored local migration-test database.");
  const database = databaseFromUri(uri);
  await mongoose.connect(uri, { dbName: database });

  try {
    const migrationVersions = mongoose.connection.collection<{
      _id: string;
      completedAt?: Date;
      backupConfirmed?: boolean;
    }>("migration_versions");
    const alreadyComplete = await migrationVersions.findOne({ _id: "npr_minor_units_v1" });
    if (alreadyComplete) {
      console.log("NPR minor-unit migration is already complete; no documents changed.");
      return;
    }

    const tripsCollection = mongoose.connection.collection("trips");
    const expensesCollection = mongoose.connection.collection("expenses");
    const trips = await tripsCollection.find({ [VERSION_FIELD]: { $ne: 1 } }).toArray();
    const expenses = await expensesCollection.find({ [VERSION_FIELD]: { $ne: 1 } }).toArray();
    printReport(trips, expenses);

    if (!apply) {
      console.log("Dry run only. No documents were changed.");
      return;
    }

    let updatedTrips = 0;
    for (const trip of trips) {
      const set = convertLegacyTrip(trip);
      if (!set) continue;
      const result = await tripsCollection.updateOne(
        { _id: trip._id, [VERSION_FIELD]: { $ne: 1 } },
        { $set: set },
      );
      updatedTrips += result.modifiedCount;
    }

    let updatedExpenses = 0;
    for (const expense of expenses) {
      const set = convertLegacyExpense(expense);
      if (!set) continue;
      const result = await expensesCollection.updateOne(
        { _id: expense._id, [VERSION_FIELD]: { $ne: 1 } },
        { $set: set },
      );
      updatedExpenses += result.modifiedCount;
    }
    console.log(JSON.stringify({ updatedTrips, updatedExpenses }, null, 2));
    await migrationVersions.updateOne(
      { _id: "npr_minor_units_v1" },
      { $set: { completedAt: new Date(), backupConfirmed: true } },
      { upsert: true },
    );
  } finally {
    await mongoose.disconnect();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
