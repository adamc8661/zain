# Nasazení zain.cz na Cloudflare Free

Celá aplikace (React frontend, Hono API, databáze D1, úložiště fotek R2 i pravidelný cron pro expiraci rezervací) běží v rámci Cloudflare Free tieru v jednom nasazení Workers + Static Assets.

## Co je v projektu připraveno
- `wrangler.jsonc`: konfigurace Workers, Static Assets (SPA fallback), D1 databáze, R2 bucketu a cron triggeru.
- `cloudflare/worker.ts`, `cloudflare/routes-demands.ts`, `cloudflare/routes-owner-admin.ts`: kompletní API na Hono + D1 + R2 + Resend.
- `cloudflare/migrations/0001_initial.sql`: kompletní schéma všech 14 tabulek + indexy pro D1.
- `cloudflare/seed.sql`: předvyplněný katalog objektů a ukázkové poptávky vyexportované ze současné databáze.

## Postup nasazení (5 kroků)

### 1. Přihlášení k Cloudflare účtu
```bash
npx wrangler login
```

### 2. Vytvoření D1 databáze a R2 úložiště
```bash
npx wrangler d1 create zain-db
npx wrangler r2 bucket create zain-uploads
```
Z výstupu `d1 create` zkopírujte `database_id` a vložte ho do `wrangler.jsonc` místo `REPLACE_WITH_YOUR_D1_DATABASE_ID`.

### 3. Nahrání databázového schématu a úvodních dat
```bash
npm run cf:migrate:remote
npm run cf:seed:remote
```

### 4. Nastavení tajných klíčů (Secrets)
```bash
npx wrangler secret put SESSION_SECRET
npx wrangler secret put ADMIN_PASSWORD
npx wrangler secret put RESEND_API_KEY
```
Poznámka: `RESEND_API_KEY` je volitelný (zdarma na resend.com pro 3 000 e-mailů měsíčně). Pokud `ADMIN_PASSWORD` nenastavíte, aplikace nabídne jednorázové založení hesla při první návštěvě `/admin`.

### 5. Build a nasazení na Cloudflare
```bash
npm run cf:deploy
```

## Lokální testování Cloudflare Workeru
```bash
npm run build
npm run cf:migrate:local
npm run cf:seed:local
npm run cf:dev
```

## Kdykoliv chcete znovu vyexportovat lokální katalog do `cloudflare/seed.sql`
```bash
npm run cf:export-seed
```
