/** npm run demo:check [url]: the stage checklist; see src/demo/check.ts. */
import { main } from "../src/demo/check.ts";

process.exitCode = await main();
