import {
  Entity, Index, ManyToOne, Property, 
} from '@mikro-orm/core';
import { AbstractAuthEntity, type AuthUserReference } from './abstract-auth.entity';

@Entity({ tableName: 'email_verification_tokens' })
export class EmailVerificationTokenEntity extends AbstractAuthEntity {
  @ManyToOne('UserEntity', {
    fieldName: 'user_id',
    deleteRule: 'cascade',
  })
  @Index()
  user!: AuthUserReference;

  @Property({ fieldName: 'token_hash' })
  tokenHash!: string;

  @Property({ fieldName: 'expires_at' })
  expiresAt!: Date;

  @Property({ fieldName: 'used_at', nullable: true })
  usedAt?: Date;
}
