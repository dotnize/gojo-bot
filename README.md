# Gojo

A Discord bot for a small community server, built with discord.js and TypeScript. AI features use
OpenAI's latest Luna model.

## Features

- **Ask Gojo**: use `/ask`, mention Gojo, or reply to Gojo.
- **Translate to English**: right-click a message → **Apps** → **Translate to English**. Supports
  Filipino/Tagalog, Cebuano/Bisaya, Mandarin, and mixed messages.
- **Catch-up**: `/catch-up` summarizes recent messages privately. Chosen channels can also get
  automatic summaries.
- **Join/leave logs**: who joined and who likely invited them, and who left, was kicked, or was
  banned.
- **Community tools**: reaction roles, a server info message, and `/embed` and `/say`.

See [language tools](./docs/language-tools.md) for translation and catch-up details, including
privacy and limits.

## Setup

1. Run `pnpm install`.
2. In the Discord Developer Portal, enable the **Message Content Intent**. Join/leave logs also need
   the **Server Members Intent**.
3. Copy `.env.example` to `.env` and fill it in. Other feature settings live in
   `src/features/*/config.ts`.
4. Run `pnpm deploy-cmds` to register commands, and again whenever a command definition changes.
5. Run `pnpm dev` for watch mode, or `pnpm start` in production. Keep `data/` on persistent storage
   and run only one bot process.

The bot needs these permissions beyond reading and sending messages and embeds:

- **Reaction roles**: Manage Roles and Manage Messages, with the bot's role above every role it
  assigns.
- **Join/leave logs**: View Audit Log, Manage Server, and Manage Channels.
- **Automatic catch-ups**: Create Public Threads and Send Messages in Threads.

## License

[MIT](./LICENSE)
