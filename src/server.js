const app = require('./app');
const env = require('./config/env');
const { connectDB, disconnectDB } = require('./config/db');
const logger = require('./utils/logger');

let server;
let isShuttingDown = false;

const startServer = async () => {
  try {
    await connectDB(env.mongodbUri);

    server = app.listen(env.port, () => {
      logger.info(`CRM Sales Management Server running on port ${env.port}`, {
        environment: env.nodeEnv,
        apiPrefix: env.apiPrefix,
        docs: `http://localhost:${env.port}/api-docs`,
      });
      if (typeof process.send === 'function') {
        process.send('ready');
      }
    });

    server.on('error', async (err) => {
      logger.error('HTTP server error', {
        code: err.code,
        port: env.port,
        message: err.message,
      });
      await disconnectDB();
      process.exit(1);
    });
  } catch (err) {
    logger.error('Failed to start server', { message: err.message });
    process.exit(1);
  }
};

const gracefulShutdown = async (signal) => {
  if (isShuttingDown) return;
  isShuttingDown = true;

  logger.warn(`${signal} received. Starting graceful shutdown...`);
  if (server) {
    server.close(async () => {
      await disconnectDB();
      logger.info('HTTP server and MongoDB connection closed');
      process.exit(0);
    });
  } else {
    await disconnectDB();
    process.exit(0);
  }
};

process.on('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));

process.on('unhandledRejection', (reason) => {
  logger.error('Unhandled Promise Rejection', {
    message: reason instanceof Error ? reason.message : String(reason),
  });
  gracefulShutdown('UNHANDLED_REJECTION');
});

startServer();
