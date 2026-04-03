# Telegram Logo Badge Bot

Telegram-бот для создания круглых иконок с логотипами компаний и бейджем флага.

## Функционал

1. Пользователь пишет название компании
2. Бот находит 3 логотипа через DuckDuckGo и предлагает на выбор
3. Пользователь выбирает логотип или загружает свой
4. Пользователь выбирает флаг (РФ / КЗ / без флага)
5. Бот генерирует круглую иконку с бейджем флага в 3 размерах: 32x32, 64x64, 128x128

## Tech Stack

- Node.js 20+ / TypeScript
- [grammY](https://grammy.dev/) — Telegram Bot framework
- [sharp](https://sharp.pixelplumbing.com/) — обработка изображений
- DuckDuckGo — поиск логотипов (без API-ключа)

## Быстрый старт

```bash
# Установка
npm install

# Настройка
cp .env.example .env
# Заполни TELEGRAM_BOT_TOKEN в .env

# Разработка
npm run dev

# Сборка и запуск
npm run build
npm start
```

## Environment Variables

| Variable | Required | Description |
|---|---|---|
| `TELEGRAM_BOT_TOKEN` | Yes | Токен бота от @BotFather |

## Deploy (Railway)

1. Push в GitHub
2. Подключи репозиторий в Railway
3. Добавь `TELEGRAM_BOT_TOKEN` в переменные окружения (без кавычек!)
4. Railway автоматически задеплоит из `main`

## Структура проекта

```
src/
├── index.ts           # Точка входа, загрузка env
├── bot.ts             # Обработчики команд и сообщений
├── logo-search.ts     # Поиск логотипов через DuckDuckGo
├── image-processor.ts # Обработка изображений (circle crop, badge)
└── flags/
    ├── ru.png         # Флаг России (круглый)
    └── kz.png         # Флаг Казахстана (круглый)
```
