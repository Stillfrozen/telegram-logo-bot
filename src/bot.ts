/**
 * Telegram bot conversation flow.
 * State machine: idle -> awaiting_logo_choice -> awaiting_flag_choice -> idle
 */
import {
  Bot,
  InlineKeyboard,
  InputFile,
  type Context,
  GrammyError,
  HttpError,
} from 'grammy';
import { searchLogos, downloadImage } from './logo-search.js';
import { generateIcons, type FlagType } from './image-processor.js';

type UserState =
  | { step: 'idle' }
  | {
      step: 'awaiting_logo_choice';
      companyName: string;
      logoUrls: string[];
    }
  | {
      step: 'awaiting_flag_choice';
      companyName: string;
      logoBuffer: Buffer;
    };

// In-memory user state
const userStates = new Map<number, UserState>();

function getState(userId: number): UserState {
  return userStates.get(userId) ?? { step: 'idle' };
}

function setState(userId: number, state: UserState): void {
  userStates.set(userId, state);
}

function resetState(userId: number): void {
  userStates.set(userId, { step: 'idle' });
}

export function createBot(token: string): Bot {
  const bot = new Bot(token);

  // /start command
  bot.command('start', async (ctx) => {
    const userId = ctx.from?.id;
    if (userId) resetState(userId);

    await ctx.reply(
      '👋 Привет! Я создаю круглые иконки с логотипами компаний.\n\n' +
        '📝 Просто напиши название компании, и я найду логотипы для тебя.\n\n' +
        'Пример: Apple, Сбербанк, Kaspi',
    );
  });

  // /reset command
  bot.command('reset', async (ctx) => {
    const userId = ctx.from?.id;
    if (userId) resetState(userId);
    await ctx.reply('🔄 Состояние сброшено. Напиши название компании.');
  });

  // Handle callback queries (button presses)
  bot.on('callback_query:data', async (ctx) => {
    const userId = ctx.from.id;
    const data = ctx.callbackQuery.data;
    const state = getState(userId);

    await ctx.answerCallbackQuery();

    // Logo choice callback
    if (data.startsWith('logo_') && state.step === 'awaiting_logo_choice') {
      const index = parseInt(data.replace('logo_', ''), 10);

      if (data === 'logo_custom') {
        // User wants to upload their own logo
        setState(userId, {
          step: 'awaiting_logo_choice',
          companyName: state.companyName,
          logoUrls: [], // empty = waiting for custom upload
        });
        await ctx.reply(
          '📎 Отправь мне логотип как фото или файл (PNG предпочтительно).',
        );
        return;
      }

      if (index < 0 || index >= state.logoUrls.length) {
        await ctx.reply('❌ Неверный выбор. Попробуй ещё раз.');
        return;
      }

      await ctx.reply('⏳ Загружаю выбранный логотип...');

      const logoBuffer = await downloadImage(state.logoUrls[index]);
      if (!logoBuffer) {
        await ctx.reply(
          '❌ Не удалось загрузить логотип. Попробуй выбрать другой или загрузить свой.',
        );
        return;
      }

      setState(userId, {
        step: 'awaiting_flag_choice',
        companyName: state.companyName,
        logoBuffer,
      });

      await sendFlagChoiceKeyboard(ctx);
      return;
    }

    // Flag choice callback
    if (data.startsWith('flag_') && state.step === 'awaiting_flag_choice') {
      const flagType = data.replace('flag_', '') as FlagType;

      if (!['ru', 'kz', 'none'].includes(flagType)) {
        await ctx.reply('❌ Неверный выбор флага.');
        return;
      }

      await ctx.reply('⏳ Генерирую иконки...');

      try {
        const icons = await generateIcons(state.logoBuffer, flagType);

        // Send all 3 sizes as documents
        for (const icon of icons) {
          await ctx.replyWithDocument(
            new InputFile(icon.buffer, `${state.companyName}_${icon.size}x${icon.size}.png`),
            {
              caption: `${icon.size}x${icon.size}`,
            },
          );
        }

        await ctx.reply(
          '✅ Готово! Отправь название другой компании для новой иконки.',
        );
      } catch (error) {
        const errMsg = error instanceof Error ? error.message : 'Unknown error';
        const errStack = error instanceof Error ? error.stack : '';
        console.error('Icon generation failed:', errMsg);
        console.error('Stack:', errStack);
        await ctx.reply(
          `❌ Ошибка при генерации иконки: ${errMsg}\nПопробуй другой логотип.`,
        );
      }

      resetState(userId);
      return;
    }

    // Unexpected callback
    await ctx.reply('🤔 Неожиданное действие. Напиши /reset чтобы начать заново.');
  });

  // Handle photo messages (custom logo upload)
  bot.on(['message:photo', 'message:document'], async (ctx) => {
    const userId = ctx.from?.id;
    if (!userId) return;

    const state = getState(userId);

    if (state.step !== 'awaiting_logo_choice') {
      // If user sends a photo in idle state, ignore or treat as company name
      await ctx.reply(
        '📝 Сначала напиши название компании, а потом я предложу варианты логотипов.',
      );
      return;
    }

    try {
      let fileId: string;

      if (ctx.message?.photo && ctx.message.photo.length > 0) {
        // Get the largest photo
        fileId = ctx.message.photo[ctx.message.photo.length - 1].file_id;
      } else if (ctx.message?.document) {
        fileId = ctx.message.document.file_id;
      } else {
        await ctx.reply('❌ Не могу обработать этот файл.');
        return;
      }

      await ctx.reply('⏳ Обрабатываю изображение...');

      const file = await ctx.api.getFile(fileId);
      const fileUrl = `https://api.telegram.org/file/bot${token}/${file.file_path}`;
      const logoBuffer = await downloadImage(fileUrl);

      if (!logoBuffer) {
        await ctx.reply('❌ Не удалось загрузить изображение. Попробуй ещё раз.');
        return;
      }

      setState(userId, {
        step: 'awaiting_flag_choice',
        companyName: state.companyName,
        logoBuffer,
      });

      await sendFlagChoiceKeyboard(ctx);
    } catch (error) {
      console.error(
        'Photo processing error:',
        error instanceof Error ? error.message : 'Unknown error',
      );
      await ctx.reply('❌ Ошибка при обработке изображения.');
    }
  });

  // Handle text messages (company name)
  bot.on('message:text', async (ctx) => {
    const userId = ctx.from?.id;
    if (!userId) return;

    const text = ctx.message.text.trim();
    if (!text || text.startsWith('/')) return;

    const state = getState(userId);

    // If awaiting logo choice with empty urls (waiting for custom upload), but got text
    // Treat as new company name search
    resetState(userId);

    await ctx.reply(`🔍 Ищу логотипы для "${text}"...`);

    try {
      const logoUrls = await searchLogos(text, 3);

      if (logoUrls.length === 0) {
        await ctx.reply(
          '❌ Не удалось найти логотипы. Попробуй другое название или загрузи свой логотип.\n\n' +
            '📎 Чтобы загрузить свой, сначала напиши название компании, затем отправь изображение.',
        );

        // Still set state so user can upload custom
        setState(userId, {
          step: 'awaiting_logo_choice',
          companyName: text,
          logoUrls: [],
        });
        return;
      }

      // Download thumbnails and send them
      const keyboard = new InlineKeyboard();
      let sentCount = 0;

      for (let i = 0; i < logoUrls.length; i++) {
        const imgBuffer = await downloadImage(logoUrls[i]);
        if (imgBuffer) {
          try {
            await ctx.replyWithPhoto(new InputFile(imgBuffer, `logo_${i + 1}.png`), {
              caption: `Вариант ${i + 1}`,
            });
            keyboard.text(`✅ Вариант ${sentCount + 1}`, `logo_${i}`);
            sentCount++;
          } catch {
            // Image might not be valid for Telegram
            console.error(`Failed to send logo option ${i}`);
          }
        }
      }

      if (sentCount === 0) {
        await ctx.reply(
          '❌ Не удалось загрузить найденные логотипы. Попробуй загрузить свой.',
        );
        setState(userId, {
          step: 'awaiting_logo_choice',
          companyName: text,
          logoUrls: [],
        });
        return;
      }

      keyboard.row();
      keyboard.text('📎 Загрузить свой', 'logo_custom');

      setState(userId, {
        step: 'awaiting_logo_choice',
        companyName: text,
        logoUrls,
      });

      await ctx.reply('Выбери логотип или загрузи свой:', {
        reply_markup: keyboard,
      });
    } catch (error) {
      console.error(
        'Search error:',
        error instanceof Error ? error.message : 'Unknown error',
      );
      await ctx.reply('❌ Ошибка при поиске. Попробуй ещё раз.');
      resetState(userId);
    }
  });

  // Error handler
  bot.catch((err) => {
    const ctx = err.ctx;
    console.error(`Error while handling update ${ctx.update.update_id}:`);

    const e = err.error;
    if (e instanceof GrammyError) {
      console.error('Error in request:', e.message);
    } else if (e instanceof HttpError) {
      console.error('Could not contact Telegram:', e.message);
    } else {
      console.error('Unknown error:', e instanceof Error ? e.message : e);
    }
  });

  return bot;
}

async function sendFlagChoiceKeyboard(ctx: Context): Promise<void> {
  const keyboard = new InlineKeyboard()
    .text('🇷🇺 Россия', 'flag_ru')
    .text('🇰🇿 Казахстан', 'flag_kz')
    .text('🚫 Без флага', 'flag_none');

  await ctx.reply('Выбери флаг для бейджа:', {
    reply_markup: keyboard,
  });
}
