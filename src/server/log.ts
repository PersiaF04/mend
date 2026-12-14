/** One JSON object per line on stdout (errors on stderr), so logs stay greppable on stage. */
export type Level = "info" | "warn" | "error";
export type Logger = (level: Level, msg: string, extra?: Record<string, unknown>) => void;

export const jsonLog: Logger = (level, msg, extra = {}) => {
  const line = JSON.stringify({ time: new Date().toISOString(), level, msg, ...extra });
  (level === "error" ? process.stderr : process.stdout).write(line + "\n");
};

export const silentLog: Logger = () => {};
