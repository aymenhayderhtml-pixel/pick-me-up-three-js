export const LogLevel = {
  DEBUG: 0,
  INFO: 1,
  WARN: 2,
  ERROR: 3,
  NONE: 4
};

class Logger {
  constructor() {
    this.level = LogLevel.INFO;
    this.prefix = '[Aetherfall]';
  }

  setLevel(level) {
    this.level = level;
  }

  debug(...args) {
    if (this.level <= LogLevel.DEBUG) {
      console.debug(`%c${this.prefix} [DEBUG]`, 'color: #94a3b8; font-weight: bold;', ...args);
    }
  }

  info(...args) {
    if (this.level <= LogLevel.INFO) {
      console.info(`%c${this.prefix} [INFO]`, 'color: #38bdf8; font-weight: bold;', ...args);
    }
  }

  warn(...args) {
    if (this.level <= LogLevel.WARN) {
      console.warn(`%c${this.prefix} [WARN]`, 'color: #e5b849; font-weight: bold;', ...args);
    }
  }

  error(...args) {
    if (this.level <= LogLevel.ERROR) {
      console.error(`%c${this.prefix} [ERROR]`, 'color: #ef4444; font-weight: bold;', ...args);
    }
  }

  safeExecute(fn, contextMessage = 'Operation failed') {
    try {
      return fn();
    } catch (err) {
      this.error(`${contextMessage}:`, err);
      return null;
    }
  }
}

export const logger = new Logger();
