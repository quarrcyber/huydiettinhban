import { createServer } from './server.js';

const PORT = Number(process.env.PORT ?? 3001);
const HOST = process.env.HOST ?? '0.0.0.0';

const { app } = await createServer();
await app.listen({ port: PORT, host: HOST });
console.log(`[ek-server] listening on http://${HOST}:${PORT}`);
