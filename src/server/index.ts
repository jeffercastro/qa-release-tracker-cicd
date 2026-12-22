import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import { BugStore } from './store/bugStore.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const staticDir = path.resolve(__dirname, '../client');

const PORT = Number(process.env.PORT || 3001);
const HOST = process.env.HOST || '0.0.0.0';

const server = createApp(new BugStore(), staticDir);

server.listen(PORT, HOST, () => {
  console.log(`QA Release Tracker server running at http://${HOST}:${PORT}`);
});
