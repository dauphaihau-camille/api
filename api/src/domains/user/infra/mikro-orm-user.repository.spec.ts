import type { EntityManager } from '@mikro-orm/postgresql';
import type { StorageService } from '~/integrations/storage/app/ports/storage.service';
import { UserStatus } from '~/domains/auth/domain/enums/user-status.enum';
import { UserAvatarSourceType } from '~/domains/auth/domain/models/user-avatar';
import { MikroOrmUserRepository } from './mikro-orm-user.repository';
import { UserEntity } from './persistence/entities/user.entity';

describe('MikroOrmUserRepository', () => {
  it('returns no summaries for an empty id list without querying', async () => {
    const fork = jest.fn();
    const entityManager = { fork } as unknown as EntityManager;
    const repository = new MikroOrmUserRepository(
      entityManager,
      {} as StorageService,
    );

    await expect(repository.findSummariesByIds([])).resolves.toEqual([]);
    expect(fork).not.toHaveBeenCalled();
  });

  it('finds user summaries by ids and resolves internal avatars', async () => {
    const user = {
      id: 'user-1',
      version: 2,
      email: 'member@example.com',
      displayName: 'Member User',
      avatarSourceType: UserAvatarSourceType.INTERNAL,
      avatarStorageKey: 'avatars/user-1.png',
      status: UserStatus.ACTIVE,
    } as UserEntity;
    const userRepository = {
      find: jest.fn().mockResolvedValue([user]),
    };
    const entityManager = {
      fork: jest.fn().mockReturnThis(),
      getRepository: jest.fn().mockReturnValue(userRepository),
    } as unknown as EntityManager;
    const storageService = {
      getPublicUrl: jest
        .fn()
        .mockReturnValue('https://cdn.example.com/avatars/user-1.png'),
    } as unknown as StorageService;
    const repository = new MikroOrmUserRepository(entityManager, storageService);

    await expect(
      repository.findSummariesByIds(['user-1']),
    ).resolves.toEqual([
      {
        id: 'user-1',
        version: 2,
        email: 'member@example.com',
        displayName: 'Member User',
        avatar: 'https://cdn.example.com/avatars/user-1.png',
        status: UserStatus.ACTIVE,
      },
    ]);
    expect(userRepository.find).toHaveBeenCalledWith({
      id: { $in: ['user-1'] },
    });
  });

  it('normalizes email when finding a user summary by email', async () => {
    const user = {
      id: 'user-1',
      version: 1,
      email: 'member@example.com',
      status: UserStatus.ACTIVE,
    } as UserEntity;
    const findOne = jest.fn().mockResolvedValue(user);
    const entityManager = {
      fork: jest.fn().mockReturnThis(),
      findOne,
    } as unknown as EntityManager;
    const repository = new MikroOrmUserRepository(
      entityManager,
      {} as StorageService,
    );

    await expect(
      repository.findSummaryByEmail('  Member@Example.COM  '),
    ).resolves.toEqual({
      id: 'user-1',
      version: 1,
      email: 'member@example.com',
      displayName: undefined,
      status: UserStatus.ACTIVE,
    });
    expect(findOne).toHaveBeenCalledWith(UserEntity, {
      email: 'member@example.com',
    });
  });

  it('lists user summaries with pagination and sorting options', async () => {
    const user = {
      id: 'user-1',
      version: 1,
      email: 'member@example.com',
      displayName: 'Member User',
      status: UserStatus.ACTIVE,
    } as UserEntity;
    const userRepository = {
      findAndCount: jest.fn().mockResolvedValue([[user], 12]),
    };
    const entityManager = {
      fork: jest.fn().mockReturnThis(),
      getRepository: jest.fn().mockReturnValue(userRepository),
    } as unknown as EntityManager;
    const repository = new MikroOrmUserRepository(
      entityManager,
      {} as StorageService,
    );

    await expect(
      repository.findAll({
        page: 3,
        limit: 10,
        sort: { field: 'displayName', direction: 'asc' },
      }),
    ).resolves.toEqual({
      items: [
        {
          id: 'user-1',
          version: 1,
          email: 'member@example.com',
          displayName: 'Member User',
          status: UserStatus.ACTIVE,
        },
      ],
      total: 12,
    });
    expect(userRepository.findAndCount).toHaveBeenCalledWith({}, {
      limit: 10,
      offset: 20,
      orderBy: { displayName: 'asc' },
    });
  });

  it('finds a single user summary by id', async () => {
    const user = {
      id: 'user-1',
      version: 1,
      email: 'member@example.com',
      status: UserStatus.ACTIVE,
    } as UserEntity;
    const findOne = jest.fn().mockResolvedValue(user);
    const entityManager = {
      fork: jest.fn().mockReturnThis(),
      findOne,
    } as unknown as EntityManager;
    const repository = new MikroOrmUserRepository(
      entityManager,
      {} as StorageService,
    );

    await expect(repository.findById('user-1')).resolves.toMatchObject({
      id: 'user-1',
      email: 'member@example.com',
      status: UserStatus.ACTIVE,
    });
    expect(findOne).toHaveBeenCalledWith(UserEntity, { id: 'user-1' });
  });
});
