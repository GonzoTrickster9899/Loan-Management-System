const { randomUUID } = require('crypto');
const pino = require('pino');
const pinoHttp = require('pino-http');
const { env } = require('./env');

const CENSOR = '[Redacted]';

const SENSITIVE_KEYS = [
  'authorization',
  'cookie',
  'set-cookie',
  'password',
  'currentPassword',
  'newPassword',
  'confirmPassword',
  'token',
  'accessToken',
  'refreshToken',
  'tempToken',
  'twoFactorSecret',
  'twoFactorBackupCodes',
  'backupCodes',
  'fileData',
];

// pino wildcards match exactly one level, so list each key at every depth we log.
const REDACT_PATHS = SENSITIVE_KEYS.flatMap((key) => {
  const isIdentifier = /^\w+$/.test(key);
  const property = isIdentifier ? `.${key}` : `["${key}"]`;
  return [isIdentifier ? key : property, `*${property}`, `*.*${property}`, `*.*.*${property}`];
});

// Email links carry their one-time token in the path, so a logged URL could be used
// to take over an account.
const TOKEN_PATH = /(\/(?:verify-email|reset-password)\/)[^/?#]+/gi;
const SENSITIVE_QUERY = new RegExp(`([?&](?:${SENSITIVE_KEYS.join('|')})=)[^&#]*`, 'gi');

const redactUrl = (url = '') => url.replace(TOKEN_PATH, `$1${CENSOR}`).replace(SENSITIVE_QUERY, `$1${CENSOR}`);

// Headers are left out on purpose: they hold credentials, and Referer can hold a
// password reset link.
const serializeRequest = (req) => ({
  id: req.id,
  method: req.method,
  url: redactUrl(req.originalUrl || req.url),
  remoteAddress: req.ip || req.socket?.remoteAddress,
  userAgent: req.headers?.['user-agent'],
});

const serializeResponse = (res) => ({
  // Null means the client disconnected before a response was sent.
  statusCode: res.headersSent ? res.statusCode : null,
});

// Copies known fields only. Errors can carry user data as extra properties: body-parser
// attaches the raw request body, and Mongoose attaches the rejected value.
const serializeError = (err) => {
  if (!(err instanceof Error)) return err;

  // V8 quotes part of the invalid JSON in the message and the stack.
  if (err.type === 'entity.parse.failed') {
    return { type: err.name, message: 'Request body is not valid JSON', statusCode: err.statusCode };
  }

  const { type, message, stack } = pino.stdSerializers.err(err);
  return { type, message, code: err.code, statusCode: err.statusCode, stack };
};

const createPrettyStream = () => {
  if (env.NODE_ENV !== 'development') return undefined;

  try {
    return require('pino-pretty')({
      sync: true,
      translateTime: 'SYS:HH:MM:ss',
      // The message already holds the method, URL, status, and time.
      ignore: 'pid,hostname,req,res,responseTime',
    });
  } catch {
    // pino-pretty is a dev dependency, so a production install prints JSON instead.
    return undefined;
  }
};

const DEFAULT_LEVEL = env.LOG_LEVEL || (env.NODE_ENV === 'test' ? 'silent' : 'info');

const createLogger = ({ destination = createPrettyStream(), level = DEFAULT_LEVEL } = {}) =>
  pino(
    {
      level,
      redact: { paths: REDACT_PATHS, censor: CENSOR },
      serializers: { req: serializeRequest, res: serializeResponse, err: serializeError },
    },
    destination
  );

const describeRequest = (req, res, responseTime) =>
  `${req.method} ${redactUrl(req.originalUrl || req.url)} ${res.statusCode} ${responseTime}ms`;

const createRequestLogger = (logger) =>
  pinoHttp({
    logger,
    // Without this, pino-http replaces the serializers above with its own, which log
    // headers and every error property.
    wrapSerializers: false,
    genReqId: () => randomUUID(),
    customLogLevel: (req, res, err) => {
      if (err || res.statusCode >= 500) return 'error';
      if (res.statusCode >= 400) return 'warn';
      return 'info';
    },
    customSuccessMessage: describeRequest,
    customErrorMessage: (req, res, err, responseTime) => describeRequest(req, res, responseTime),
  });

module.exports = { logger: createLogger(), createLogger, createRequestLogger, redactUrl };
