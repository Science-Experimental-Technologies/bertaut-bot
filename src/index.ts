import 'dotenv/config';
import { BotConfig } from './config/BotConfig';
import { BertautClient } from './client';

async function main(): Promise<void> {
  const config = new BotConfig();
  const client = new BertautClient(config);
  let shuttingDown = false;

  const shutdown = (signal: string): void => {
    if (shuttingDown) {
      return;
    }

    shuttingDown = true;
    void client.destroy().finally(() => {
      client.logger.info(`Berhenti karena ${signal}.`);
      process.exit(0);
    });
  };

  process.once('SIGINT', () => shutdown('SIGINT'));
  process.once('SIGTERM', () => shutdown('SIGTERM'));

  await client.login(config.token).catch((error: unknown) => {
    client.logger.error('❌ Discord login failed', error);
    process.exitCode = 1;
  });
}

void main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`❌ ${message}\n`);
  process.exitCode = 1;
});
