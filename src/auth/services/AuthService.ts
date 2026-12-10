import { randomUUID } from 'node:crypto';
import { withUserLock } from '../../database/transaction.js';
import { Role } from '../../user/constants/Roles.js';
import { UserStatus } from '../../user/constants/UserStatus.js';
import UserRepository from '../../user/repository/UserRepository.js';
import UserService from '../../user/services/UserService.js';
import AppError from '../../util/AppError.js';
import passwordUtil from '../../util/password.js';
import secretKey from '../../util/secretKey.js';
import PermissionService from '../../staff/services/PermissionService.js';
import AdminRepository from '../../staff/repository/AdminRepository.js';
import type { User } from '../../user/models/User.js';
import type {
  ActivateInput,
  AuthResult,
  ClientInfo,
  LoginInput,
  Me,
  RegisterInput,
} from '../models/Auth.js';
import ActivationKeyRepository from '../repository/ActivationKeyRepository.js';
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

// One answer for every failure (unknown email, wrong, used or expired key, account not pending),
// so the endpoint can't be used to learn which emails belong to admins.
const invalidKey = (): AppError => new AppError(401, 'Invalid or expired activation key');

// An admin's first sign-in: the one-time key proves who they are, and they choose a password.
async function activate(input: ActivateInput, client: ClientInfo): Promise<AuthResult> {
  const key = await ActivationKeyRepository.findByHash(secretKey.hash(input.secretKey));
  if (!key || key.usedAt || key.expiresAt <= new Date()) throw invalidKey();

  // Hashed before taking the lock: bcrypt is slow, and the lock blocks the user's other requests.
  const password = await passwordUtil.hash(input.password);
  const email = UserService.normalizeEmail(input.email);

  return withUserLock(key.userId, async (tx) => {
    // Re-read under the lock: the admin may have been deactivated or deleted meanwhile.
    const user = await UserRepository.findById(key.userId, tx);
    const pendingAdmin =
      user?.email === email &&
      user.role === Role.ADMIN &&
      user.status === UserStatus.PENDING_ACTIVATION;
    if (!pendingAdmin) throw invalidKey();
    // The real guarantee against two concurrent activations with one key (the check above
    // `withUserLock` is only a fast path).
    if (!(await ActivationKeyRepository.consume(key.id, new Date(), tx))) throw invalidKey();

    await UserRepository.activateAdmin(user.id, password, tx);
    return TokenService.openSession(user.id, client, tx);
  });
}

async function me(user: User): Promise<Me> {
  if (user.role === Role.CUSTOMER) return user;
  // The super admin holds no jobs: they pass every check instead.
  const jobs =
    user.role === Role.ADMIN ? ((await AdminRepository.findById(user.id))?.jobs ?? []) : [];
  return { ...user, jobs, permissions: await PermissionService.forUser(user) };
}

export default {
  register,
  login,
  activate,
  me,
  refresh: TokenService.refresh,
  logout: TokenService.endSession,
};
