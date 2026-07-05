/**
 * 内存日志缓冲 — 供监控面板展示终端输出
 */

export type LogLevel = "info" | "warn" | "error" | "debug" | "trace" | "fatal";

export interface LogEntry {
  id: number;
  timestamp: string;
  level: LogLevel;
  name: string;
  message: string;
}

const MAX_LOGS = 1000;
let nextId = 1;
const buffer: LogEntry[] = [];

function formatTimestamp(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  const hours = String(now.getHours()).padStart(2, "0");
  const minutes = String(now.getMinutes()).padStart(2, "0");
  const seconds = String(now.getSeconds()).padStart(2, "0");
  return `${year}-${month}-${day} ${hours}:${minutes}:${seconds}`;
}

export function appendLog(level: LogLevel, name: string, message: string): LogEntry {
  const entry: LogEntry = {
    id: nextId++,
    timestamp: formatTimestamp(),
    level,
    name,
    message,
  };

  buffer.push(entry);
  if (buffer.length > MAX_LOGS) {
    buffer.shift();
  }

  return entry;
}

export function getLogs(options: { limit?: number; after?: number } = {}): LogEntry[] {
  const limit = options.limit ?? 200;
  const after = options.after;

  let logs = buffer;
  if (after !== undefined && Number.isFinite(after)) {
    logs = buffer.filter((entry) => entry.id > after);
  }

  if (logs.length <= limit) {
    return [...logs];
  }

  return logs.slice(-limit);
}

export function clearLogs(): void {
  buffer.length = 0;
}
