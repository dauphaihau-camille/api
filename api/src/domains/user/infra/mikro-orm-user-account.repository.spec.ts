import { LockMode, OptimisticLockError } from '@mikro-orm/core';
import type { EntityManager } from '@mikro-orm/postgresql';
import { UserStatus } from '~/domains/auth/domain/enums/user-status.enum';
import { UserAvatarSourceType } from '~/domains/auth/domain/models/user-avatar';
import { UserVersionConflictError } from '../app/errors/user-app.error';
import { MikroOrmUserAccountRepository } from './mikro-orm-user-account.repository';
import { UserEntity } from './persistence/entities/user.entity';

describe('MikroOrmUserAccountRepository', () => {
  it('finds accounts by exact email without normalizing the input', async () => {
    const user = {
      id: 'user-1',
      version: 1,
      email: 'Member@Example.COM',
      status: UserStatus.ACTIVE,
    } as UserEntity;
    const userRepository = {
      findOne: jest.fn().mockResolvedValue(user),
    };
    const entityManager = {
      fork: jest.fn().mockReturnThis(),
      getRepository: jest.fn().mockReturnValue(userRepository),
    } as unknown as EntityManager;
    const repository = new MikroOrmUserAccountRepository(entityManager);

    await expect(
      repository.findByEmail('Member@Example.COM'),
    ).resolves.toMatchObject({
      id: 'user-1',
      version: 1,
      email: 'Member@Example.COM',
      status: UserStatus.ACTIVE,
    });
    expect(userRepository.findOne).toHaveBeenCalledWith({
      email: 'Member@Example.COM',
    });
  });

  it('creates an account and flushes it', async () => {
    const flush = jest.fn().mockResolvedValue(undefined);
    const createdUser = {
      id: 'user-1',
      version: 1,
      email: 'member@example.com',
      displayName: 'Member User',
      avatarSourceType: UserAvatarSourceType.INTERNAL,
      avatarStorageKey: 'avatars/user-1.png',
      status: UserStatus.ACTIVE,
      emailVerifiedAt: new Date('2026-01-01T00:00:00.000Z'),
    } as UserEntity;
    const userRepository = {
      create: jest.fn().mockReturnValue(createdUser),
    };
    const persist = jest.fn().mockReturnValue({ flush });
    const entityManager = {
      fork: jest.fn().mockReturnThis(),
      getRepository: jest.fn().mockReturnValue(userRepository),
      persist,
    } as unknown as EntityManager;
    const repository = new MikroOrmUserAccountRepository(entityManager);

    const result = await repository.create({
      email: 'member@example.com',
      displayName: 'Member User',
      avatarSourceType: UserAvatarSourceType.INTERNAL,
      avatarStorageKey: 'avatars/user-1.png',
      status: UserStatus.ACTIVE,
      emailVerifiedAt: new Date('2026-01-01T00:00:00.000Z'),
    });

    expect(userRepository.create).toHaveBeenCalledWith({
      email: 'member@example.com',
      displayName: 'Member User',
      avatarSourceType: UserAvatarSourceType.INTERNAL,
      avatarSourceUrl: undefined,
      avatarStorageKey: 'avatars/user-1.png',
      status: UserStatus.ACTIVE,
      emailVerifiedAt: new Date('2026-01-01T00:00:00.000Z'),
    });
    expect(persist).toHaveBeenCalledWith(createdUser);
    expect(flush).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({
      id: 'user-1',
      email: 'member@example.com',
      displayName: 'Member User',
    });
  });

  it('returns null when updating a missing account without flushing', async () => {
    const userRepository = {
      findOne: jest.fn().mockResolvedValue(null),
    };
    const persist = jest.fn();
    const entityManager = {
      fork: jest.fn().mockReturnThis(),
      getRepository: jest.fn().mockReturnValue(userRepository),
      persist,
    } as unknown as EntityManager;
    const repository = new MikroOrmUserAccountRepository(entityManager);

    await expect(
      repository.update('missing-user', { version: 1 }),
    ).resolves.toBeNull();
    expect(userRepository.findOne).toHaveBeenCalledWith(
      { id: 'missing-user' },
      { lockMode: LockMode.OPTIMISTIC, lockVersion: 1 },
    );
    expect(persist).not.toHaveBeenCalled();
  });

  it('updates an account with optimistic locking and clears null avatar fields', async () => {
    const flush = jest.fn().mockResolvedValue(undefined);
    const user = {
      id: 'user-1',
      version: 3,
      email: 'member@example.com',
      displayName: 'Old Name',
      avatarSourceType: UserAvatarSourceType.EXTERNAL,
      avatarSourceUrl: 'https://example.com/avatar.png',
      status: UserStatus.ACTIVE,
    } as UserEntity;
    const userRepository = {
      findOne: jest.fn().mockResolvedValue(user),
    };
    const persist = jest.fn().mockReturnValue({ flush });
    const entityManager = {
      fork: jest.fn().mockReturnThis(),
      getRepository: jest.fn().mockReturnValue(userRepository),
      persist,
    } as unknown as EntityManager;
    const repository = new MikroOrmUserAccountRepository(entityManager);

    const result = await repository.update('user-1', {
      version: 3,
      displayName: 'New Name',
      avatarSourceType: null,
      avatarSourceUrl: null,
      status: UserStatus.DISABLED,
    });

    expect(userRepository.findOne).toHaveBeenCalledWith(
      { id: 'user-1' },
      { lockMode: LockMode.OPTIMISTIC, lockVersion: 3 },
    );
    expect(user.displayName).toBe('New Name');
    expect(user.avatarSourceType).toBeUndefined();
    expect(user.avatarSourceUrl).toBeUndefined();
    expect(user.status).toBe(UserStatus.DISABLED);
    expect(persist).toHaveBeenCalledWith(user);
    expect(flush).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({
      id: 'user-1',
      displayName: 'New Name',
      status: UserStatus.DISABLED,
    });
  });

  it('throws the user version conflict error on optimistic lock mismatch', async () => {
    const userRepository = {
      findOne: jest
        .fn()
        .mockRejectedValue(new OptimisticLockError('version mismatch')),
    };
    const entityManager = {
      fork: jest.fn().mockReturnThis(),
      getRepository: jest.fn().mockReturnValue(userRepository),
    } as unknown as EntityManager;
    const repository = new MikroOrmUserAccountRepository(entityManager);

    await expect(
      repository.update('user-1', { version: 1 }),
    ).rejects.toBeInstanceOf(UserVersionConflictError);
  });

  it('marks the email as verified and flushes the update', async () => {
    const flush = jest.fn().mockResolvedValue(undefined);
    const user = {
      id: 'user-1',
      status: UserStatus.ACTIVE,
    } as UserEntity;
    const userRepository = {
      findOneOrFail: jest.fn().mockResolvedValue(user),
    };
    const entityManager = {
      fork: jest.fn().mockReturnThis(),
      getRepository: jest.fn().mockReturnValue(userRepository),
      flush,
    } as unknown as EntityManager;
    const repository = new MikroOrmUserAccountRepository(entityManager);
    const verifiedAt = new Date('2026-02-01T00:00:00.000Z');

    await repository.setEmailVerifiedAt('user-1', verifiedAt);

    expect(userRepository.findOneOrFail).toHaveBeenCalledWith({ id: 'user-1' });
    expect(user.emailVerifiedAt).toBe(verifiedAt);
    expect(flush).toHaveBeenCalledTimes(1);
  });

  it('propagates the not-found error when verifying a missing account', async () => {
    const missing = new Error('UserEntity not found');
    const userRepository = {
      findOneOrFail: jest.fn().mockRejectedValue(missing),
    };
    const entityManager = {
      fork: jest.fn().mockReturnThis(),
      getRepository: jest.fn().mockReturnValue(userRepository),
    } as unknown as EntityManager;
    const repository = new MikroOrmUserAccountRepository(entityManager);

    await expect(
      repository.setEmailVerifiedAt('missing-user', new Date()),
    ).rejects.toBe(missing);
  });
});
