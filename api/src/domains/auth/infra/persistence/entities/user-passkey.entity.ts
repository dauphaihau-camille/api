import {
  Entity,
  Index,
  ManyToOne,
  Property,
  Unique,
} from '@mikro-orm/core';
import { AbstractAuthEntity, type AuthUserReference } from './abstract-auth.entity';

@Entity({ tableName: 'user_passkeys' })
export class UserPasskeyEntity extends AbstractAuthEntity {
  @ManyToOne('UserEntity', {
    fieldName: 'user_id',
    deleteRule: 'cascade',
  })
  @Index()
  user!: AuthUserReference;

  @Property({ fieldName: 'credential_id', type: 'text' })
  @Unique()
  credentialId!: string;

  @Property({ fieldName: 'public_key', type: 'text' })
  publicKey!: string;

  @Property({ fieldName: 'counter' })
  counter = 0;

  @Property({ fieldName: 'transports', type: 'json', nullable: true })
  transports?: string[];

  @Property({ fieldName: 'device_label', nullable: true })
  deviceLabel?: string;

  @Property({ fieldName: 'last_used_at', nullable: true })
  lastUsedAt?: Date;
}
