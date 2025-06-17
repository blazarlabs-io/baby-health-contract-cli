import { TestnetRemoteConfig } from "./config";
import { createLogger } from "./logger-utils";
import { run } from "./cli";

const config = new TestnetRemoteConfig();
const logger = await createLogger(config.logDir);
await run(config, logger);
