/**
 * Logger with optional file output.
 * File logging is opt-in (off by default) to avoid leaving forensic traces.
 * Console logging is always active for dev/debug sessions.
 */
import { app } from 'electron';
import * as fs from 'fs';
import * as path from 'path';

let logPath = '';
let logStream: fs.WriteStream | null = null;
let fileLoggingEnabled = false;

export function initLogger(): void {
  const userDataPath = app.getPath('userData');
  logPath = path.join(userDataPath, 'service.log');
}

/**
 * Enable or disable file logging at runtime.
 * When enabled, creates/truncates the log file.
 * When disabled, closes the stream.
 */
export function setFileLogging(enabled: boolean): void {
  fileLoggingEnabled = enabled;
  if (enabled && !logStream) {
    logStream = fs.createWriteStream(logPath, { flags: 'w' });
    log('File logging enabled');
  } else if (!enabled && logStream) {
    logStream.end();
    logStream = null;
  }
}

export function isFileLoggingEnabled(): boolean {
  return fileLoggingEnabled;
}

function timestamp(): string {
  return new Date().toISOString().replace('T', ' ').slice(0, 19);
}

export function log(...args: any[]): void {
  const msg = `[${timestamp()}] ${args.map(a => typeof a === 'object' ? JSON.stringify(a) : String(a)).join(' ')}`;
  console.log(msg);
  if (fileLoggingEnabled) logStream?.write(msg + '\n');
}

export function logError(...args: any[]): void {
  const msg = `[${timestamp()}] ERROR: ${args.map(a => {
    if (a instanceof Error) return `${a.message}\n${a.stack}`;
    if (typeof a === 'object') return JSON.stringify(a);
    return String(a);
  }).join(' ')}`;
  console.error(msg);
  if (fileLoggingEnabled) logStream?.write(msg + '\n');
}

export function getLogPath(): string {
  return logPath;
}
