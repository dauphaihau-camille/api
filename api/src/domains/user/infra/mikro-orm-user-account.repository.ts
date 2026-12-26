import { LockMode, OptimisticLockError } from '@mikro-orm/core';
import { EntityManager } from '@mikro-orm/postgresql';
import { Injectable } from '@nestjs/common';
import { UserVersionConflictError } from '../app/errors/user-app.error';
import {
  type CreateUserAccountData,
  type UpdateUserAccountData,
  UserAccountStore,
  type UserAccountRecord,
} from '../app/ports/user-account.repository';
import { UserEntity } from './persistence/entities/user.entity';

@Injectable()
export class MikroOrmUserAccountRepository implements UserAccountStore {
  constructor(private readonly entityManager: EntityManager) {}

  async findByEmail(email: string): Promise<UserAccountRecord | null> {
    const user = await this.entityManager
      .fork()
      .getRepository(UserEntity)
      .findOne({ email });

    return user ? this.toRecord(user) : null;
  }

  async findById(id: string): Promise<UserAccountRecord | null> {
    const user = await this.entityManager
      .fork()
      .getRepository(UserEntity)
      .findOne({ id });

    return user ? this.toRecord(user) : null;
  }

  async create(input: CreateUserAccountData): Promise<UserAccountRecord> {
    const entityManager = this.entityManager.fork();
    const userRepository = entityManager.getRepository(UserEntity);
    const user = userRepository.create({
      email: input.email,
      displayName: input.displayName,
      avatarSourceType: input.avatarSourceType,
      avatarSourceUrl: input.avatarSourceUrl,
      avatarStorageKey: input.avatarStorageKey,
      status: input.status,
      emailVerifiedAt: input.emailVerifiedAt,
    });

    await entityManager.persist(user).flush();

    return this.toRecord(user);
  }

  async update(
    id: string,
    input: UpdateUserAccountData,
  ): Promise<UserAccountRecord | null> {
    const entityManager = this.entityManager.fork();
    const userRepository = entityManager.getRepository(UserEntity);

    try {
      const user = await userRepository.findOne({ id }, {
        lockMode: LockMode.OPTIMISTIC,
        lockVersion: input.version,
      });

      if (!user) {
        return null;
      }

      if (input.displayName !== undefined) {
        user.displayName = input.displayName;
      }

      if (input.avatarSourceType !== undefined) {
        user.avatarSourceType = input.avatarSourceType ?? undefined;
      }

      if (input.avatarSourceUrl !== undefined) {
        user.avatarSourceUrl = input.avatarSourceUrl ?? undefined;
      }

      if (input.avatarStorageKey !== undefined) {
        user.avatarStorageKey = input.avatarStorageKey ?? undefined;
      }

      if (input.status !== undefined) {
        user.status = input.status;
      }

      await entityManager.persist(user).flush();

      return this.toRecord(user);
    }
    catch (error) {
      if (error instanceof OptimisticLockError) {
        throw new UserVersionConflictError();
      }

      throw error;
    }
  }

  async setEmailVerifiedAt(id: string, date: Date): Promise<void> {
    const entityManager = this.entityManager.fork();
    const user = await entityManager
      .getRepository(UserEntity)
      .findOneOrFail({ id });

    user.emailVerifiedAt = date;

    await entityManager.flush();
  }

  private toRecord(user: UserEntity): UserAccountRecord {
    return {
      id: user.id,
      version: user.version,
      email: user.email,
      displayName: user.displayName,
      avatarSourceType: user.avatarSourceType,
      avatarSourceUrl: user.avatarSourceUrl,
      avatarStorageKey: user.avatarStorageKey,
      status: user.status,
      emailVerifiedAt: user.emailVerifiedAt,
    };
  }
}
