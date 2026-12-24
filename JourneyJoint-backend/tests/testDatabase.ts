import "dotenv/config";
import crypto from "node:crypto";

const testUri = process.env.TEST_MONGODB_URI;
const developmentUri = process.env.MONGODB_URI;

function parseMongoTarget(value: string | undefined, variable: string): { uri: URL; database: string } {
  if (!value) throw new Error(`${variable} must be set before running database integration tests.`);
  let uri: URL;
  try {
    uri = new URL(value);
  } catch {
    throw new Error(`${variable} must be a valid MongoDB URI before running database integration tests.`);
  }
  if (!["mongodb:", "mongodb+srv:"].includes(uri.protocol)) {
    throw new Error(`${variable} must use a MongoDB URI.`);
  }
  const database = decodeURIComponent(uri.pathname.replace(/^\/+|\/+$/g, ""));
  if (!database) throw new Error(`${variable} must name a database ending in "_test".`);
  return { uri, database };
}

if (!testUri) throw new Error("TEST_MONGODB_URI must be set before running database integration tests.");
if (developmentUri && testUri === developmentUri) {
  throw new Error("TEST_MONGODB_URI must not equal MONGODB_URI.");
}

const testTarget = parseMongoTarget(testUri, "TEST_MONGODB_URI");
if (!testTarget.database.endsWith("_test")) {
  throw new Error('TEST_MONGODB_URI database name must end in "_test".');
}
if (!["localhost", "127.0.0.1", "::1"].includes(testTarget.uri.hostname)) {
  throw new Error("Database integration tests only run against a local MongoDB host.");
}

export function createUniqueTestMongoUri(): string {
  const uri = new URL(testTarget.uri);
  uri.pathname = `/phase1_${process.pid}_${crypto.randomUUID().replaceAll("-", "")}_test`;
  return uri.toString();
}
