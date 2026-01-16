import { createLogger, LoggerContext } from "../src";

const logger = createLogger();

const ctx: LoggerContext = {
  service: "demo",
  env: "dev",
  version: "0.1.0",
  correlation_id: "c-1",
};

console.log("---- before base logger ----");
logger.info(ctx, "base_log", { password: "x" });

console.log("---- before bind ----");
const sl = logger.bind(ctx);
console.log("---- after bind ----");

sl.info("scoped_log", { name: "a", password: "y" });

console.log("---- done ----");
