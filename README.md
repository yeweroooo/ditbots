# ditbots

WhatsApp bot written in full TypeScript (ESM) built on the [neoxr-bot (5.0-ZAPO)](https://github.com/neoxr/neoxr-bot/tree/5.0-ZAPO) architecture, `@neoxr/zapo`, and `zapo-js`.

## Requirements

- Node.js `>= 20.9.0`
- `ffmpeg` (for audio/sticker media conversion plugins)

## Setup

1. Install dependencies:

   ```bash
   npm install
   ```

2. Create local configuration files (excluded from git):

   ```bash
   cp .env.example .env
   cp config.example.json config.json
   ```

3. Edit `config.json` with your owner number and pairing number/code. Media, search, and utility plugins use the keyless Siputzx public REST API (`SIPUTZX_API_ENDPOINT` in `.env`); optionally set Neoxr `API_KEY` as fallback for `igs`, `mediafire`, `nobg`, `ocr`, and `remini`, or `DATABASE_URL` for cloud stores.

## Database & Store Support

- **Default (local)**: SQLite via `@zapo-js/store-sqlite` and `@neoxr/zapo`'s SQLite proxy (`DATABASE_URL` empty).
- **Cloud DB**: Set `DATABASE_URL` in `.env` to a MongoDB, PostgreSQL, MySQL, or Redis connection string; `src/lib/adapter.ts` selects the matching `@neoxr/zapo` proxy automatically.

## Commands

```bash
npm run typecheck   # Type-check with TypeScript strict mode
npm run build       # Compile src/ -> dist/
npm start           # Run compiled dist/index.js
npm run dev         # Run src/index.ts directly via tsx
npm test            # Run automated test suite
```

## Security Notes

- `config.json` and `.env` are ignored by `.gitignore` — never commit credentials or auth sessions.
- `plugins/spr.ts` requires `owner: true`, `ENABLE_RELAY=true`, and `WP_KEY`.
- `plugins/exec.ts` restricts `=>`, `>`, and `$` strictly to configured owners and can be disabled with `ENABLE_EVAL=false`.
- `plugins/downloader/fetch.ts` blocks private, loopback, link-local, and non-HTTP(S) URLs to prevent SSRF.
