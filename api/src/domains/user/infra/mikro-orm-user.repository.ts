import { EntityManager } from '@mikro-orm/postgresql';
import { Injectable } from '@nestjs/common';
import { StorageService } from '~/integrations/storage/app/ports/storage.service';
import { resolveUserAvatarUrl } from '~/integrations/storage/app/user-avatar-url.util';
import { UserRepository } from '../app/ports/user.repository';
import type {
  ListUsersQuery,
  ListUsersRepositoryResult,
  UserSummary,
} from '../app/user.types';
import { UserEntity } from './persistence/entities/user.entity';

const USER_SORT_FIELD_MAP = {
  createdAt: 'createdAt',
  email: 'email',
  displayName: 'displayName',
  status: 'status',
} as const;

@Injectable()
export class MikroOrmUserRepository implements UserRepository {
  constructor(
    private readonly entityManager: EntityManager,
    private readonly storageService: StorageService,
  ) {}

  async findAll(query: ListUsersQuery): Promise<ListUsersRepositoryResult> {
    const [users, total] = await this.entityManager
      .fork()
      .getRepository(UserEntity)
      .findAndCount({}, {
        limit: query.limit,
        offset: (query.page - 1) * query.limit,
        orderBy: {
          [USER_SORT_FIELD_MAP[query.sort.field]]: query.sort.direction,
        },
      });

    return {
      items: users.map(user => this.toSummary(user)),
      total,
    };
  }

  async findById(id: string): Promise<UserSummary | null> {
    const user = await this.entityManager
      .fork()
      .findOne(UserEntity, { id });

    return user ? this.toSummary(user) : null;
  }

  async findSummariesByIds(ids: string[]): Promise<UserSummary[]> {
    if (ids.length === 0) {
      return [];
    }

    const users = await this.entityManager
      .fork()
      .getRepository(UserEntity)
      .find({ id: { $in: ids } });

    return users.map(user => this.toSummary(user));
  }

  async findSummaryByEmail(email: string): Promise<UserSummary | null> {
    const user = await this.entityManager
      .fork()
      .findOne(UserEntity, { email: email.trim().toLowerCase() });

    return user ? this.toSummary(user) : null;
  }

  private toSummary(user: UserEntity): UserSummary {
    const avatar = resolveUserAvatarUrl(user, this.storageService);

    return {
      id: user.id,
      version: user.version,
      email: user.email,
      displayName: user.displayName,
      ...(avatar ? { avatar } : {}),
      status: user.status,
    };
  }
}
