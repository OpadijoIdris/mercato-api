import { randomUUID } from 'node:crypto';
import { UserStatus } from '../../user/constants/UserStatus.js';
import UserRepository from '../../user/repository/UserRepository.js';
import UserService from '../../user/services/UserService.js';
import AppError from '../../util/AppError.js';
import passwordUtil from '../../util/password.js';
import type { AuthResult, ClientInfo, LoginInput, RegisterInput } from '../models/Auth.js';
import TokenService from './TokenService.js';

// Compared against when there is no real hash, so "unknown email" takes as long as "wrong
// password" and response time can't reveal which emails exist.
const dummyHash = passwordUtil.hash(randomUUID());

async function register(input: RegisterInput, client: ClientInfo): Promise<AuthResult> {
  const user = await UserService.createCustomer(input);
  return TokenService.startSession(user.id, client);
}

async function login(input: LoginInput, client: ClientInfo): Promise<AuthResult> {
  const account = await UserRepository.findCredentials(UserService.normalizeEmail(input.email));
  const matches = await passwordUtil.compare(
    input.password,
    account?.password ?? (await dummyHash),
  );

  // A pending account has no password to check, so it is told to activate whatever was sent.
  if (account?.status === UserStatus.PENDING_ACTIVATION) {
    throw new AppError(403, 'Account not active. Activate it with your secret key');
  }
  if (!account?.password || !matches) throw new AppError(401, 'Invalid email or password');
  // Deactivated is only revealed here, after a correct password (403 from startSession).
  return TokenService.startSession(account.id, client);
}

export default {
  register,
  login,
  refresh: TokenService.refresh,
  logout: TokenService.endSession,
};
