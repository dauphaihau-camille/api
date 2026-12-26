import { NotFoundError } from '@mikro-orm/core';
import { EntityManager } from '@mikro-orm/postgresql';
import { Injectable } from '@nestjs/common';
import { getEntityReference } from '~/platform/persistence/entity-reference';
import { UserAccountStore } from '~/domains/user/app/ports/user-account.repository';
import type { OAuthAccount } from '../../domain/models/oauth-account';
import {
  CreateOAuthAccountInput,
  OAuthAccountRepository,
} from '../../app/ports/oauth-account.repository';
import type { OAuthProvider } from '../../app/auth.types';
import type { AuthUserReference } from './entities/abstract-auth.entity';
import { OAuthAccountEntity } from './entities/oauth-account.entity';

@Injectable()
export class MikroOrmOAuthAccountRepository implements OAuthAccountRepository {
  constructor(
    private readonly entityManager: EntityManager,
    private readonly userAccountStore: UserAccountStore,
  ) {}

  async findByProviderAccount(
    provider: OAuthProvider,
    providerUserId: string,
  ): Promise<OAuthAccount | null> {
    const repository = this.entityManager.fork().getRepository(OAuthAccountEntity);
    const oauthAccount = await repository.findOne(
      {
        provider,
        providerUserId,
      },
      {
        populate: ['user'],
      },
    );

    return oauthAccount ? this.toDomain(oauthAccount) : null;
  }

  async create(input: CreateOAuthAccountInput): Promise<OAuthAccount> {
    const user = await this.userAccountStore.findById(input.userId);

    if (!user) {
      throw NotFoundError.findOneFailed('UserEntity', { id: input.userId });
    }

    const entityManager = this.entityManager.fork();
    const oauthAccountRepository = entityManager.getRepository(OAuthAccountEntity);
    const oauthAccount = oauthAccountRepository.create({
      user: getEntityReference<AuthUserReference>(
        entityManager,
        'UserEntity',
        user.id,
      ),
      provider: input.provider,
      providerUserId: input.providerUserId,
      email: input.email,
    });

    await entityManager.persist(oauthAccount).flush();

    return this.toDomain(oauthAccount);
  }

  private toDomain(oauthAccount: OAuthAccountEntity): OAuthAccount {
    return {
      id: oauthAccount.id,
      userId: oauthAccount.user.id,
      provider: oauthAccount.provider,
      providerUserId: oauthAccount.providerUserId,
      email: oauthAccount.email,
    };
  }
}
