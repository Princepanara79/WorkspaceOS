process.env.SKIP_DB_CONNECT = 'true';
process.env.DATABASE_URL ??= 'postgresql://app_user:placeholder@localhost:5432/workshopos';
process.env.BETTER_AUTH_SECRET ??= 'openapi_generation_placeholder_secret_32_chars';

import * as fs from 'fs';
import * as path from 'path';
import { createConfiguredApp } from './main';

async function exportOpenApi() {
  const { app, document } = await createConfiguredApp();
  const outPath = path.resolve(process.cwd(), 'openapi.json');
  fs.writeFileSync(outPath, JSON.stringify(document, null, 2), 'utf8');
  await app.close();
  console.log(`OpenAPI spec written to ${outPath}`);
}

exportOpenApi().catch((err) => {
  console.error(err);
  process.exit(1);
});
