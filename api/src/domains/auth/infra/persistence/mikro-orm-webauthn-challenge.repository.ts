import { EntityManager } from '@mikro-orm/postgresql';
import { Injectable } from '@nestjs/common';
import {
  CreateWebAuthnChallengeInput,
  WebAuthnChallengeRepository,
} from '../../app/ports/webauthn-challenge.repository';
import type {
  WebAuthnChallenge,
  WebAuthnChallengeType,
} from '../../domain/models/webauthn-challenge';
import { getEntityReference } from '~/platform/persistence/entity-reference';
import type { AuthUserReference } from './entities/abstract-auth.entity';
import { WebAuthnChallengeEntity } from './entities/webauthn-challenge.entity';

interface WebAuthnChallengeRow {
  id: string;
  challenge: string;
  type: WebAuthnChallengeType;
  user_id: string | null;
  expires_at: Date | string;
  consumed_at: Date | string | null;
}

@Injectable()
export class MikroOrmWebAuthnChallengeRepository
implements WebAuthnChallengeRepository {
  constructor(private readonly entityManager: EntityManager) {}

  async create(
    input: CreateWebAuthnChallengeInput,
  ): Promise<WebAuthnChallenge> {
    const entityManager = this.entityManager.fork();
    const repository = entityManager.getRepository(WebAuthnChallengeEntity);

    const challenge = repository.create({
      challenge: input.challenge,
      type: input.type,
      user: input.userId
        ? getEntityReference<AuthUserReference>(
          entityManager,
          'UserEntity',
          input.userId,
        )
        : undefined,
      expiresAt: input.expiresAt,
    });

    await entityManager.persist(challenge).flush();

    return this.toDomain(challenge);
  }

  async consumeForRegistration(
    id: string,
    userId: string,
  ): Promise<WebAuthnChallenge | null> {
    return this.consumeChallenge(id, 'registration', userId);
  }

  async consumeForLogin(
    id: string,
  ): Promise<WebAuthnChallenge | null> {
    return this.consumeChallenge(id, 'authentication', null);
  }

  private async consumeChallenge(
    id: string,
    type: WebAuthnChallengeType,
    userId: string | null,
  ): Promise<WebAuthnChallenge | null> {
    const connection = this.entityManager.fork().getConnection();

    const ownerCondition = userId === null
      ? '"user_id" is null'
      : '"user_id" = ?';

    const params = userId === null
      ? [id, type]
      : [id, type, userId];

    const rows = await connection.execute<WebAuthnChallengeRow[]>(
      `update "webauthn_challenges"
        set "consumed_at" = now(), "updated_at" = now()
        where "id" = ?
          and "type" = ?
          and ${ownerCondition}
          and "consumed_at" is null
          and "expires_at" > now()
        returning "id", "challenge", "type", "user_id", "expires_at", "consumed_at"`,
      params,
    );

    const row = rows[0];

    if (!row) {
      return null;
    }

    return {
      id: row.id,
      challenge: row.challenge,
      type: row.type,
      userId: row.user_id ?? undefined,
      expiresAt: new Date(row.expires_at),
      consumedAt: row.consumed_at ? new Date(row.consumed_at) : undefined,
    };
  }

  private toDomain(entity: WebAuthnChallengeEntity): WebAuthnChallenge {
    return {
      id: entity.id,
      challenge: entity.challenge,
      type: entity.type,
      userId: entity.user?.id,
      expiresAt: entity.expiresAt,
      consumedAt: entity.consumedAt,
    };
  }
}
