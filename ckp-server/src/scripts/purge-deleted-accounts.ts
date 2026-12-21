import { loadConfig } from '../config.js';
import { createDb } from '../db/pool.js';
import { createStorage } from '../storage/index.js';
import { purgeDeletedAccounts } from '../domain/users/deletion.js';
const config = loadConfig();
if (!config.database.url) throw new Error('DATABASE_URL required');
const db = createDb({connectionString:config.database.url,ssl:config.database.ssl,max:2});
try {
  const result = await purgeDeletedAccounts(db,createStorage(config),new Date());
  console.log(JSON.stringify(result));
  if (result.failed) process.exitCode=1;
} finally { await db.close(); }
