import type {
  ActivationKey as ActivationKeyRow,
  RefreshToken as RefreshTokenRow,
} from '../../database/generated/client.js';
import type { AdminJob } from '../../staff/models/Admin.js';
import type { User } from '../../user/models/User.js';
import type { Permission } from '../constants/Permissions.js';

export type RefreshToken = RefreshTokenRow;
export type ActivationKey = ActivationKeyRow;

// Where a session came from, recorded for auditing.
export interface ClientInfo {
  ip: string | null;
  userAgent: string | null;
}

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  // Access token lifetime in seconds.
  expiresIn: number;
}

// `/auth/me`: staff also see their jobs and what they may do, so a client can show only the
// screens they can use.
export type Me = User | (User & { jobs: AdminJob[]; permissions: Permission[] });

export interface AuthResult extends TokenPair {
  user: User;
}

export type {
  ActivateInput,
  LoginInput,
  RefreshInput,
  RegisterInput,
} from '../schemas/AuthSchema.js';
