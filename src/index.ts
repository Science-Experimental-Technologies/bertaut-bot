import 'dotenv/config';
import { BotConfig } from './config/BotConfig';
import { BertautBot } from './core/BertautBot';

async function main(): Promise<void> {
  const config = new BotConfig();

  if (!config.token) {
    console.error('❌ DISCORD_TOKEN is not set. Copy .env.example to .env and fill it in.');
    process.exit(1);
  }

  const bot = new BertautBot(config);
  await bot.start();
}

void main().catch((error) => {
  console.error('❌ Discord login failed:', error instanceof Error ? error.message : error);
  process.exit(1);
});
