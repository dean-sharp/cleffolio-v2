import { createLogger } from './logger.ts';

/**
 * Logs an error that nothing handled, then stops. Node would print its message, which can quote
 * titles and email addresses.
 */
export function logCrashes(): void {
  process.on('uncaughtException', (error) => {
    createLogger().fatal({ err: error }, 'Stopped by an unexpected error');
    process.exit(1);
  });
}
