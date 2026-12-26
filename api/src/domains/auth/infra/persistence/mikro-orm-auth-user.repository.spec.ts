import type { EntityManager } from '@mikro-orm/postgresql';
import type { StorageService } from '~/integrations/storage/app/ports/storage.service';
import { UserVersionConflictError } from '~/domains/user/app/errors/user-app.error';
import type {
  UserAccountRecord,
  UserAccountStore,
} from '~/domains/user/app/ports/user-account.repository';
import { UserStatus } from '../../domain/enums/user-status.enum';
import { UserAvatarSourceType } from '../../domain/models/user-avatar';
import { Email } from '../../domain/value-objects/email';
import { PasswordHash } from '../../domain/value-objects/password-hash';
import {
  UserAccountVersionConflictError,
} from '../../app/ports/auth-user.repository';
import { MikroOrmAuthUserRepository } from './mikro-orm-auth-user.repository';
import { UserCredentialEntity } from './entities/user-credential.entity';
import { UserRoleEntity } from './entities/user-role.entity';

function buildStore(
  overrides: Partial<jest.Mocked<UserAccountStore>> = {},
): jest.Mocked<UserAccountStore> {
  return {
    findByEmail: jest.fn(),
    findById: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    setEmailVerifiedAt: jest.fn(),
    ...overrides,
  };
}

describe('MikroOrmAuthUserRepository', () => {
  it('creates the first Password Credential when updating a Passwordless Account password', async () => {
    const flush = jest.fn().mockResolvedValue(undefined);
    const persist = jest.fn().mockReturnValue({ flush });
    const userReference = { id: 'user-1' };
    const createdCredential = {
      id: 'credential-1',
      user: userReference,
      passwordHash: 'hashed-password',
      passwordUpdatedAt: new Date('2026-01-01T00:00:00.000Z'),
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    } as UserCredentialEntity;
    const credentialRepository = {
      findOne: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockReturnValue(createdCredential),
    };
    const entityManager = {
      fork: jest.fn().mockReturnThis(),
      getReference: jest.fn().mockReturnValue(userReference),
      getRepository: jest.fn().mockReturnValue(credentialRepository),
      persist,
    } as unknown as EntityManager;
    const userAccountStore = buildStore({
      findById: jest.fn().mockResolvedValue({
        id: 'user-1',
        version: 1,
        email: 'member@example.com',
        status: UserStatus.ACTIVE,
      }),
    });
    const repository = new MikroOrmAuthUserRepository(
      entityManager,
      {} as StorageService,
      userAccountStore,
    );
    const passwordUpdatedAt = new Date('2026-02-01T00:00:00.000Z');

    await repository.updatePassword({
      userId: 'user-1',
      passwordHash: PasswordHash.fromPersisted('$2b$new-hashed-password'),
      passwordUpdatedAt,
    });

    expect(userAccountStore.findById).toHaveBeenCalledWith('user-1');
    expect(credentialRepository.findOne).toHaveBeenCalledWith({ user: 'user-1' });
    expect(credentialRepository.create).toHaveBeenCalledWith({
      user: userReference,
      passwordHash: '$2b$new-hashed-password',
      passwordUpdatedAt,
    });
    expect(createdCredential.passwordHash).toBe('$2b$new-hashed-password');
    expect(createdCredential.passwordUpdatedAt).toBe(passwordUpdatedAt);
    expect(persist).toHaveBeenCalledWith(createdCredential);
    expect(flush).toHaveBeenCalledTimes(1);
  });

  it('creates a user account through the user store and persists its credential', async () => {
    const flush = jest.fn().mockResolvedValue(undefined);
    const persist = jest.fn().mockReturnValue({ flush });
    const userReference = { id: 'user-1' };
    const createdUser: UserAccountRecord = {
      id: 'user-1',
      version: 1,
      email: 'member@example.com',
      displayName: 'Member User',
      status: UserStatus.ACTIVE,
    };
    const createdCredential = {
      id: 'credential-1',
      user: userReference,
      passwordHash: '$2b$04$123456789012345678901u8QTs4lJx0pK7ydjXfQ6PS/UPTzQ0zQG',
      passwordUpdatedAt: new Date('2026-01-01T00:00:00.000Z'),
    } as UserCredentialEntity;
    const credentialRepository = {
      create: jest.fn().mockReturnValue(createdCredential),
    };
    const entityManager = {
      fork: jest.fn().mockReturnThis(),
      getReference: jest.fn().mockReturnValue(userReference),
      getRepository: jest.fn((entity: unknown) => {
        if (entity === UserCredentialEntity) {
          return credentialRepository;
        }

        throw new Error('Unexpected repository');
      }),
      persist,
    } as unknown as EntityManager;
    const userAccountStore = buildStore({
      create: jest.fn().mockResolvedValue(createdUser),
    });
    const repository = new MikroOrmAuthUserRepository(
      entityManager,
      {} as StorageService,
      userAccountStore,
    );
    const passwordUpdatedAt = new Date('2026-02-01T00:00:00.000Z');

    const result = await repository.create({
      email: Email.create('member@example.com'),
      displayName: 'Member User',
      status: UserStatus.ACTIVE,
      passwordHash: PasswordHash.fromPersisted('$2b$new-hashed-password'),
      passwordUpdatedAt,
    });

    expect(userAccountStore.create).toHaveBeenCalledWith({
      email: 'member@example.com',
      displayName: 'Member User',
      avatarSourceType: undefined,
      avatarSourceUrl: undefined,
      avatarStorageKey: undefined,
      status: UserStatus.ACTIVE,
      emailVerifiedAt: undefined,
    });
    expect(credentialRepository.create).toHaveBeenCalledWith({
      user: userReference,
      passwordHash: '$2b$new-hashed-password',
      passwordUpdatedAt,
    });
    expect(persist).toHaveBeenCalledWith(createdCredential);
    expect(result.id).toBe('user-1');
    expect(result.email.toString()).toBe('member@example.com');
    expect(result.passwordHash?.toString()).toBe(
      '$2b$04$123456789012345678901u8QTs4lJx0pK7ydjXfQ6PS/UPTzQ0zQG',
    );
  });

  it('maps user version conflicts to the auth repository conflict error', async () => {
    const entityManager = {
      fork: jest.fn().mockReturnThis(),
    } as unknown as EntityManager;
    const userAccountStore = buildStore({
      update: jest.fn().mockRejectedValue(new UserVersionConflictError()),
    });
    const repository = new MikroOrmAuthUserRepository(
      entityManager,
      {} as StorageService,
      userAccountStore,
    );

    await expect(
      repository.update('user-1', { version: 2, displayName: 'Stale' }),
    ).rejects.toBeInstanceOf(UserAccountVersionConflictError);
    expect(userAccountStore.update).toHaveBeenCalledWith('user-1', {
      version: 2,
      displayName: 'Stale',
    });
  });

  it('returns null when the user store does not find the account to update', async () => {
    const entityManager = {
      fork: jest.fn().mockReturnThis(),
    } as unknown as EntityManager;
    const userAccountStore = buildStore({
      update: jest.fn().mockResolvedValue(null),
    });
    const repository = new MikroOrmAuthUserRepository(
      entityManager,
      {} as StorageService,
      userAccountStore,
    );

    await expect(
      repository.update('missing-user', { version: 2 }),
    ).resolves.toBeNull();
  });

  it('loads auth relations by user id and resolves internal avatars', async () => {
    const user: UserAccountRecord = {
      id: 'user-1',
      version: 2,
      email: 'member@example.com',
      displayName: 'Member User',
      avatarSourceType: UserAvatarSourceType.INTERNAL,
      avatarStorageKey: 'avatars/user-1.png',
      status: UserStatus.ACTIVE,
    };
    const credentialRepository = {
      findOne: jest.fn().mockResolvedValue(null),
    };
    const userRoleRepository = {
      find: jest.fn().mockResolvedValue([]),
    };
    const entityManager = {
      fork: jest.fn().mockReturnThis(),
      getRepository: jest.fn((entity: unknown) => {
        if (entity === UserRoleEntity) {
          return userRoleRepository;
        }

        return credentialRepository;
      }),
    } as unknown as EntityManager;
    const storageService = {
      getPublicUrl: jest
        .fn()
        .mockReturnValue('https://cdn.example.com/avatars/user-1.png'),
    } as unknown as StorageService;
    const userAccountStore = buildStore({
      findById: jest.fn().mockResolvedValue(user),
    });
    const repository = new MikroOrmAuthUserRepository(
      entityManager,
      storageService,
      userAccountStore,
    );

    await expect(repository.findById('user-1')).resolves.toMatchObject({
      id: 'user-1',
      version: 2,
      displayName: 'Member User',
      avatar: 'https://cdn.example.com/avatars/user-1.png',
      status: UserStatus.ACTIVE,
    });
    expect(credentialRepository.findOne).toHaveBeenCalledWith({ user: 'user-1' });
    expect(userRoleRepository.find).toHaveBeenCalledWith(
      { user: 'user-1' },
      { populate: ['role.rolePermissions.permission'] },
    );
  });

  it('delegates email verification timestamps to the user store', async () => {
    const entityManager = {} as EntityManager;
    const userAccountStore = buildStore({
      setEmailVerifiedAt: jest.fn().mockResolvedValue(undefined),
    });
    const repository = new MikroOrmAuthUserRepository(
      entityManager,
      {} as StorageService,
      userAccountStore,
    );
    const verifiedAt = new Date('2026-03-01T00:00:00.000Z');

    await repository.setEmailVerifiedAt('user-1', verifiedAt);

    expect(userAccountStore.setEmailVerifiedAt).toHaveBeenCalledWith(
      'user-1',
      verifiedAt,
    );
  });
});
