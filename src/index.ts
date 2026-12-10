import { DEFAULT_PORT } from './config.js';
import { createApp } from './app.js';

const { httpServer, close } = createApp();

httpServer.listen(DEFAULT_PORT, () => {
  console.log(`Ember API + Socket.io server running on port ${DEFAULT_PORT}`);
});

const shutdown = () => {
  close().finally(() => process.exit(0));
};

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
