import type { User } from '../../user/models/User.js';

export interface AdminJob {
  id: string;
  name: string;
}

export type Admin = User & { jobs: AdminJob[] };

// Returned once, when the key is issued: the raw key is never stored or shown again.
export interface IssuedAdmin {
  admin: Admin;
  secretKey: string;
  secretKeyExpiresAt: Date;
}

export interface NewAdmin {
  firstName: string;
  lastName: string;
  email: string;
  jobIds: string[];
  keyHash: string;
  keyExpiresAt: Date;
}

export type {
  CreateAdminInput,
  ListAdminsQuery,
  ReplaceAdminJobsInput,
} from '../schemas/AdminSchema.js';
