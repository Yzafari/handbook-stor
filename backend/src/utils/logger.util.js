import winston from 'winston';

const isProduction = process.env.NODE_ENV === 'production';

// همیشه روی stdout/stderr؛ جمع‌کردن و چرخش لاگ کار Docker/سامانه مانیتورینگ است.
const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || (isProduction ? 'info' : 'debug'),
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.errors({ stack: true }),
    isProduction ? winston.format.json() : winston.format.simple(),
  ),
  transports: [new winston.transports.Console()],
});

export default logger;
