import { createLogger, LoggerContext } from ".";

const logger = createLogger();

async function main() {
  const logger = createLogger();
  const ctx = {
    service: "demo",
    env: "dev",
    version: "0.1.0",
    correlation_id: "c-1",
  };

  logger.info(ctx, "hello from smoke");
  logger.info(ctx, "hello from smoke 1");
  console.log("---- before base logger ----");
  logger.info(ctx, "base_log");
  logger.info(ctx, "base_log  2", { password: "x" });
  logger.info(ctx, "base_log 3", { password: "x" });
  logger.info(ctx, "base_log 4", { password: "x" });
  logger.info(ctx, "base_log5", { password: "x" });
  logger.info(ctx, "base_log6", { password: "x" });
  logger.info(ctx, "base_log7", { password: "x" });

  console.log("---- before bind ----");
  const sl = logger.bind(ctx);
  console.log("---- after bind ----");

  sl.info("scoped_log", { name: "a", password: "y" });
  sl.info("scoped_log 1", { name: "a", password: "y" });
  sl.info("scoped_log 3", { name: "a", password: "y" });
  sl.info("scoped_log 4", { name: "a", password: "y" });
  sl.info("scoped_log 5", { name: "a", password: "y" });
  sl.info("scoped_log 6", { name: "a", password: "y" });
  sl.flush(1);

  // Give transports time to flush / retry
  await logger.flush(5000);

  await new Promise((resolve) => setTimeout(resolve, 60000));
  console.log("---- done ----");
}

main().catch(console.error);
