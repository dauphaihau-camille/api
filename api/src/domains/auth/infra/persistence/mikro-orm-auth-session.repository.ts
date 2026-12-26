import { NotFoundError } from '@mikro-orm/core';
import { EntityManager } from '@mikro-orm/postgresql';
import { Injectable } from '@nestjs/common';
import { getEntityReference } from '~/platform/persistence/entity-reference';
import { UserAccountStore } from '~/domains/user/app/ports/user-account.repository';
import {
  AuthSessionRepository,
  CreateUserSessionInput,
} from '../../app/ports/auth-session.repository';
import type { UserSession } from '../../domain/models/user-session';
import type { AuthUserReference } from './entities/abstract-auth.entity';
import { UserSessionEntity } from './entities/user-session.entity';

@Injectable()
export class MikroOrmAuthSessionRepository implements AuthSessionRepository {
  constructor(
    private readonly entityManager: EntityManager,
    private readonly userAccountStore: UserAccountStore,
  ) {}

  async findById(id: string): Promise<UserSession | null> {
    const sessionRepository = this.entityManager
      .fork()
      .getRepository(UserSessionEntity);
    const session = await sessionRepository.findOne(
      { id },
      { populate: ['user'] },
    );

    return session ? this.toUserSession(session) : null;
  }

  async create(input: CreateUserSessionInput): Promise<UserSession> {
    const user = await this.userAccountStore.findById(input.userId);

    if (!user) {
      throw NotFoundError.findOneFailed('UserEntity', { id: input.userId });
    }

    const entityManager = this.entityManager.fork();
    const sessionRepository = entityManager.getRepository(UserSessionEntity);
    const session = sessionRepository.create({
      user: getEntityReference<AuthUserReference>(
        entityManager,
        'UserEntity',
        user.id,
      ),
      refreshTokenHash: input.refreshTokenHash,
      expiresAt: input.expiresAt,
      userAgent: input.userAgent,
      ipAddress: input.ipAddress,
    });

    await entityManager.persist(session).flush();

    return this.toUserSession(session);
  }

  async save(session: UserSession): Promise<void> {
    const entityManager = this.entityManager.fork();
    const sessionRepository = entityManager.getRepository(UserSessionEntity);
    const existingSession = await sessionRepository.findOneOrFail({
      id: session.id,
    });

    existingSession.refreshTokenHash = session.refreshTokenHash;
    existingSession.expiresAt = session.expiresAt;
    existingSession.revokedAt = session.revokedAt;
    existingSession.userAgent = session.userAgent;
    existingSession.ipAddress = session.ipAddress;

    await entityManager.flush();
  }

  async revokeAllForUser(userId: string): Promise<void> {
    const entityManager = this.entityManager.fork();
    const sessionRepository = entityManager.getRepository(UserSessionEntity);
    const activeSessions = await sessionRepository.find({
      user: userId,
      revokedAt: null,
    });

    if (activeSessions.length === 0) {
      return;
    }

    const revokedAt = new Date();

    for (const session of activeSessions) {
      session.revokedAt = revokedAt;
    }

    await entityManager.flush();
  }

  private toUserSession(session: UserSessionEntity): UserSession {
    return {
      id: session.id,
      userId: session.user.id,
      refreshTokenHash: session.refreshTokenHash,
      expiresAt: session.expiresAt,
      revokedAt: session.revokedAt,
      userAgent: session.userAgent,
      ipAddress: session.ipAddress,
    };
  }
}
