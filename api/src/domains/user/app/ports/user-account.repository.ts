import type { UserStatus } from '~/domains/auth/domain/enums/user-status.enum';
import type { UserAvatarSourceType } from '~/domains/auth/domain/models/user-avatar';

export interface UserAccountRecord {
  id: string;
  version: number;
  email: string;
  displayName?: string;
  avatarSourceType?: UserAvatarSourceType;
  avatarSourceUrl?: string;
  avatarStorageKey?: string;
  status: UserStatus;
  emailVerifiedAt?: Date;
}

export interface CreateUserAccountData {
  email: string;
  displayName?: string;
  avatarSourceType?: UserAvatarSourceType;
  avatarSourceUrl?: string;
  avatarStorageKey?: string;
  status: UserStatus;
  emailVerifiedAt?: Date;
}

export interface UpdateUserAccountData {
  version: number;
  displayName?: string;
  avatarSourceType?: UserAvatarSourceType | null;
  avatarSourceUrl?: string | null;
  avatarStorageKey?: string | null;
  status?: UserStatus;
}

export abstract class UserAccountStore {
  abstract findByEmail(email: string): Promise<UserAccountRecord | null>;
  abstract findById(id: string): Promise<UserAccountRecord | null>;
  abstract create(input: CreateUserAccountData): Promise<UserAccountRecord>;
  abstract update(id: string, input: UpdateUserAccountData): Promise<UserAccountRecord | null>;
  abstract setEmailVerifiedAt(id: string, date: Date): Promise<void>;
}
