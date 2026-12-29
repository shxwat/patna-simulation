# Player accounts

"Continue with Google" on the title. The server is one Pages Function, [`functions/api/[[path]].js`](../../../functions/api/%5B%5Bpath%5D%5D.js), and one D1 database. Until both are set up, `/api/me` answers `login: false` and the title shows only Play.

1. **Google** ([Cloud console](https://console.cloud.google.com/auth/clients), OAuth client of type *Web application*). Authorised redirect addresses:
   - `https://stage.patnasimulation.site/api/auth/callback`
   - `https://patnasimulation.site/api/auth/callback`

   The consent screen needs only the scopes `openid` and `profile`. Its privacy policy is `https://patnasimulation.site/privacy` and its terms `https://patnasimulation.site/terms`. Publish it, or only listed test users can sign in.
2. **Database**, one for each environment:

   ```sh
   npx wrangler d1 create patna-players-stage
   npx wrangler d1 execute patna-players-stage --remote --file deploy/cloudflare/login/schema.sql
   ```

   In the Pages project, Settings → Bindings, add it as `DB` (Preview for stage, Production for main).
3. **Secrets**, never in this public repository:

   ```sh
   npx wrangler pages secret put GOOGLE_CLIENT_ID --project-name patna-simulation --env preview
   npx wrangler pages secret put GOOGLE_CLIENT_SECRET --project-name patna-simulation --env preview
   ```

   `OWNER_GOOGLE` is the Google account number (`players.google`) that may read the feedback at `/feedback`. Without it nobody can.

4. Deploy again. Bindings and secrets reach only new deployments.

`node tools/login-check.mjs` runs everything without Google or Cloudflare.
