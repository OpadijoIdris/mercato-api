import { rateLimit, type Options, type RateLimitRequestHandler } from 'express-rate-limit';
import config from '../config/env.js';
import AppError from '../util/AppError.js';

const MINUTE_MS = 60 * 1000;

// Counters are kept in memory, per client IP: correct for one instance, reset by a restart.
const limiter = (options: Partial<Options>): RateLimitRequestHandler =>
  rateLimit({
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    // Goes through the error middleware, so a 429 uses the standard envelope.
    handler: (_req, _res, next) => next(new AppError(429, 'Too many attempts. Try again later')),
    // Ignoring X-Forwarded-For when no proxy is trusted is deliberate (TRUST_PROXY), so don't warn.
    validate: { xForwardedForHeader: false },
    ...options,
  });

// Slows password guessing. A successful login doesn't count, so normal use never hits the limit.
export const loginLimiter = limiter({
  windowMs: 15 * MINUTE_MS,
  limit: config.loginRateLimit,
  skipSuccessfulRequests: true,
});

// Slows mass sign-ups and probing for registered emails, so every attempt counts.
export const registerLimiter = limiter({
  windowMs: 60 * MINUTE_MS,
  limit: config.registerRateLimit,
});

// Slows guessing of activation keys. Its own counter, with the login limit; a successful
// activation doesn't count.
export const activateLimiter = limiter({
  windowMs: 15 * MINUTE_MS,
  limit: config.loginRateLimit,
  skipSuccessfulRequests: true,
});
