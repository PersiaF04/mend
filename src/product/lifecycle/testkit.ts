/**
 * Lifecycle tests run on MONGODB_TEST_URI (Atlas Local in CI), else on mongodb-memory-server.
 * Returns null when neither is available, so the test can skip with a reason.
 */
export async function lifecycleProduct() {
  let stop = async () => {};
  if (!process.env.MONGODB_TEST_URI) {
    try {
      const { MongoMemoryServer } = await import("mongodb-memory-server-core");
      const server = await MongoMemoryServer.create();
      process.env.MONGODB_TEST_URI = server.getUri();
      stop = async () => void (await server.stop());
    } catch {
      return null; // no binary and no download: nothing to test against
    }
  }
  const kit = await import("../testkit.ts"); // reads MONGODB_TEST_URI on import
  const p = await kit.startProduct();
  return { ...p, cookieFor: kit.cookieFor, close: async () => (await p.close(), await stop()) };
}
