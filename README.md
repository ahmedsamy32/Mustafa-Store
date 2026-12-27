# Mustafa-Store

Arabic RTL storefront built with React, TypeScript, Vite and the Vinext plugin. See [دليل التشغيل على ويندوز](START-HERE-AR.md) for environment setup, identity requirements, database columns and payments.

Use Node 24.13.0. Run `npm install`, configure `.env.local` from `.env.example`, run `npm run db:check` for a read-only Supabase check, then `npm run dev`. On Windows use `START-WINDOWS.cmd`.

`npm test` runs isolated route tests. `npm run build` builds the app without embedding runtime credentials. For /admin, configure STORE_ADMIN_USER_ID with the confirmed owner’s Supabase Auth user ID. The Workers build uses the BUCKET binding for uploads.
