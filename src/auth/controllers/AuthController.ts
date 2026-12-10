import type { Request, Response } from 'express';
import { currentUser } from '../../middleware/auth.js';
import ResponseService from '../../util/response.js';
import { validate } from '../../util/validate.js';
import type { ClientInfo } from '../models/Auth.js';
import {
  activateSchema,
  loginSchema,
  refreshSchema,
  registerSchema,
} from '../schemas/AuthSchema.js';
import AuthService from '../services/AuthService.js';

const clientInfo = (req: Request): ClientInfo => ({
  ip: req.ip ?? null,
  userAgent: req.get('user-agent')?.slice(0, 512) ?? null,
});

async function register(req: Request, res: Response): Promise<void> {
  const input = validate(registerSchema, req.body ?? {});
  const result = await AuthService.register(input, clientInfo(req));
  ResponseService.json(res, 201, 'Registered', result);
}

async function login(req: Request, res: Response): Promise<void> {
  const input = validate(loginSchema, req.body ?? {});
  const result = await AuthService.login(input, clientInfo(req));
  ResponseService.json(res, 200, 'Logged in', result);
}

async function activate(req: Request, res: Response): Promise<void> {
  const input = validate(activateSchema, req.body ?? {});
  const result = await AuthService.activate(input, clientInfo(req));
  ResponseService.json(res, 200, 'Account activated', result);
}

async function refresh(req: Request, res: Response): Promise<void> {
  const { refreshToken } = validate(refreshSchema, req.body ?? {});
  const result = await AuthService.refresh(refreshToken, clientInfo(req));
  ResponseService.json(res, 200, 'Tokens refreshed', result);
}

async function logout(req: Request, res: Response): Promise<void> {
  const { refreshToken } = validate(refreshSchema, req.body ?? {});
  await AuthService.logout(refreshToken);
  ResponseService.json(res, 200, 'Logged out', null);
}

async function me(req: Request, res: Response): Promise<void> {
  ResponseService.json(res, 200, 'Current user', await AuthService.me(currentUser(req)));
}

export default { register, login, activate, refresh, logout, me };
