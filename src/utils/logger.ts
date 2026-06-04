// ================================================================
// src/utils/logger.ts  – Winston logger with daily rotation
// ================================================================
import winston from 'winston';
import DailyRotateFile from 'winston-daily-rotate-file';
import path from 'path';
import { config } from '../config';

const { combine, timestamp, errors, json, colorize, printf } = winston.format;

const errorSerializer = winston.format((info: winston.Logform.TransformableInfo) => {
  for (const key of Object.keys(info)) {
    const val = info[key];
    if (val instanceof Error) {
      const obj: Record<string, unknown> = { name: val.name, message: val.message, stack: val.stack };
      // Capture Axios-specific properties
      if ('config' in val) {
        const axiosVal = val as unknown as Record<string, unknown>;
        if (axiosVal.response) {
          const resp = axiosVal.response as Record<string, unknown>;
          obj.status = resp.status;
          obj.statusText = resp.statusText;
          obj.data = resp.data;
        }
        if (axiosVal.code) obj.code = axiosVal.code;
      }
      // Capture additional enumerable properties (e.g. errno, syscall)
      for (const ownKey of Object.getOwnPropertyNames(val)) {
        if (!['name', 'message', 'stack', 'config', 'response', 'code'].includes(ownKey)) {
          obj[ownKey] = (val as unknown as Record<string, unknown>)[ownKey];
        }
      }
      info[key] = obj;
    }
  }
  return info;
})();

const consoleFormat = printf(({ level, message, timestamp, stack, ...meta }) => {
  const metaStr = Object.keys(meta).length ? ` ${JSON.stringify(meta)}` : '';
  return `${timestamp} [${level}] ${stack || message}${metaStr}`;
});

const fileRotateTransport = new DailyRotateFile({
  filename: path.join(config.logging.dir, 'app-%DATE%.log'),
  datePattern: 'YYYY-MM-DD',
  zippedArchive: true,
  maxSize: '20m',
  maxFiles: '30d',
  format: combine(errorSerializer, timestamp(), errors({ stack: true }), json()),
});

const errorRotateTransport = new DailyRotateFile({
  filename: path.join(config.logging.dir, 'error-%DATE%.log'),
  datePattern: 'YYYY-MM-DD',
  zippedArchive: true,
  maxSize: '20m',
  maxFiles: '90d',
  level: 'error',
  format: combine(errorSerializer, timestamp(), errors({ stack: true }), json()),
});

export const logger = winston.createLogger({
  level: config.logging.level,
  format: combine(errorSerializer, timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }), errors({ stack: true }), json()),
  transports: [
    fileRotateTransport,
    errorRotateTransport,
    new winston.transports.Console({
      format: combine(
        errorSerializer,
        colorize(),
        timestamp({ format: 'HH:mm:ss' }),
        errors({ stack: true }),
        consoleFormat,
      ),
    }),
  ],
  exceptionHandlers: [
    new DailyRotateFile({
      filename: path.join(config.logging.dir, 'exceptions-%DATE%.log'),
      datePattern: 'YYYY-MM-DD',
      maxFiles: '90d',
    }),
  ],
  rejectionHandlers: [
    new DailyRotateFile({
      filename: path.join(config.logging.dir, 'rejections-%DATE%.log'),
      datePattern: 'YYYY-MM-DD',
      maxFiles: '90d',
    }),
  ],
});
