import {
  Entity,
  Enum,
  Index,
  ManyToOne,
  Property,
} from '@mikro-orm/core';
import { AbstractAuthEntity, type AuthUserReference } from './abstract-auth.entity';

@Entity({ tableName: 'webauthn_challenges' })
export class WebAuthnChallengeEntity extends AbstractAuthEntity {
  @Property({ fieldName: 'challenge', type: 'text' })
  challenge!: string;

  @Enum({
    items: ['registration', 'authentication'],
    fieldName: 'type',
  })
  type!: 'registration' | 'authentication';

  @ManyToOne('UserEntity', {
    fieldName: 'user_id',
    nullable: true,
    deleteRule: 'cascade',
  })
  @Index()
  user?: AuthUserReference;

  @Property({ fieldName: 'expires_at' })
  @Index()
  expiresAt!: Date;

  @Property({ fieldName: 'consumed_at', nullable: true })
  consumedAt?: Date;
}
