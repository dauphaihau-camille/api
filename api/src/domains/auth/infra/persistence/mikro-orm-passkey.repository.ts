import { UniqueConstraintViolationException } from '@mikro-orm/core';
import { EntityManager } from '@mikro-orm/postgresql';
import { Injectable } from '@nestjs/common';
import {
  CreatePasskeyInput,
  PasskeyRepository,
} from '../../app/ports/passkey.repository';
import { getEntityReference } from '~/platform/persistence/entity-reference';
import type { Passkey } from '../../domain/models/passkey';
import type { AuthUserReference } from './entities/abstract-auth.entity';
import { UserPasskeyEntity } from './entities/user-passkey.entity';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@Injectable()
export class MikroOrmPasskeyRepository implements PasskeyRepository {
  constructor(private readonly entityManager: EntityManager) {}

  async findByCredentialId(
    credentialId: string,
  ): Promise<Passkey | null> {
    const repository = this.entityManager
      .fork()
      .getRepository(UserPasskeyEntity);
    const passkey = await repository.findOne({
      credentialId,
    });

    return passkey ? this.toDomain(passkey) : null;
  }

  async findByUserId(userId: string): Promise<Passkey[]> {
    if (!UUID_PATTERN.test(userId)) {
      return [];
    }

    const repository = this.entityManager
      .fork()
      .getRepository(UserPasskeyEntity);
    const passkeys = await repository.find(
      { user: userId },
      { orderBy: { createdAt: 'asc' } },
    );

    return passkeys.map((passkey) => this.toDomain(passkey));
  }

  async create(input: CreatePasskeyInput): Promise<Passkey | null> {
    const entityManager = this.entityManager.fork();
    const repository = entityManager.getRepository(UserPasskeyEntity);
    const user = getEntityReference<AuthUserReference>(
      entityManager,
      'UserEntity',
      input.userId,
    );
    const passkey = repository.create({
      user,
      credentialId: input.credentialId,
      publicKey: input.publicKey,
      counter: input.counter,
      transports: input.transports,
      deviceLabel: input.deviceLabel,
    });

    try {
      await entityManager.persist(passkey).flush();
    }
    catch (error) {
      if (error instanceof UniqueConstraintViolationException) {
        return null;
      }

      throw error;
    }

    return this.toDomain(passkey);
  }

  async updateUsage(
    id: string,
    input: { counter: number; lastUsedAt: Date },
  ): Promise<void> {
    const entityManager = this.entityManager.fork();
    const repository = entityManager.getRepository(UserPasskeyEntity);
    const passkey = await repository.findOneOrFail({ id });

    passkey.counter = input.counter;
    passkey.lastUsedAt = input.lastUsedAt;
    await entityManager.flush();
  }

  async updateDeviceLabelByIdAndUserId(
    id: string,
    userId: string,
    deviceLabel: string,
  ): Promise<Passkey | null> {
    if (!UUID_PATTERN.test(id) || !UUID_PATTERN.test(userId)) {
      return null;
    }

    const entityManager = this.entityManager.fork();
    const repository = entityManager.getRepository(UserPasskeyEntity);
    const passkey = await repository.findOne({
      id,
      user: userId,
    });

    if (!passkey) {
      return null;
    }

    passkey.deviceLabel = deviceLabel;
    await entityManager.flush();

    return this.toDomain(passkey);
  }

  async deleteByIdAndUserId(id: string, userId: string): Promise<boolean> {
    if (!UUID_PATTERN.test(id) || !UUID_PATTERN.test(userId)) {
      return false;
    }

    const entityManager = this.entityManager.fork();
    const repository = entityManager.getRepository(UserPasskeyEntity);
    const deletedCount = await repository.nativeDelete({
      id,
      user: userId,
    });

    return deletedCount > 0;
  }

  private toDomain(entity: UserPasskeyEntity): Passkey {
    return {
      id: entity.id,
      userId: entity.user.id,
      credentialId: entity.credentialId,
      publicKey: entity.publicKey,
      counter: entity.counter,
      transports: entity.transports,
      deviceLabel: entity.deviceLabel,
      lastUsedAt: entity.lastUsedAt,
      createdAt: entity.createdAt,
    };
  }
}
