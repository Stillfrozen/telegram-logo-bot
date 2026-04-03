/**
 * Entry point for the Telegram Logo Badge Bot.
 */
import { z } from 'zod';
import { createBot } from './bot.js';

const envSchema = z.object({
  TELEGRAM_BOT_TOKEN: z.string().min(1, 'TELEGRAM_BOT_TOKEN is required'),
});

async function main(): Promise<void> {
  // Load .env in dev
  try {
    const { config } = await import('dotenv');
    config();
  } catch {
    // dotenv not available in production, that's fine
  }

  const result = envSchema.safeParse(process.env);
  if (!result.success) {
    console.error('Missing env vars. Available keys:', Object.keys(process.env).filter(k => k.includes('TELEGRAM') || k.includes('BOT')));
    throw new Error(`Env validation failed: ${result.error.message}`);
  }

  const env = result.data;
  const bot = createBot(env.TELEGRAM_BOT_TOKEN);

  // Graceful shutdown
  const shutdown = () => {
    console.log('Shutting down...');
    bot.stop();
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);

  console.log('Bot starting...');
  await bot.start({
    onStart: (botInfo) => {
      console.log(`Bot @${botInfo.username} is running`);
    },
  });
}

main().catch((error) => {
  console.error('Fatal error:', error instanceof Error ? error.message : error);
  process.exit(1);
});
