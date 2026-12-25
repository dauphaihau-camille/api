import {
  Entity,
  Index,
  ManyToOne,
  Property,
  Unique,
} from '@mikro-orm/core';
import { AbstractAuthEntity } from './abstract-auth.entity';
import { UserEntity } from '../../../../user/infra/persistence/entities/user.entity';

@Entity({ tableName: 'user_passkeys' })
export class UserPasskeyEntity extends AbstractAuthEntity {
  @ManyToOne(() => UserEntity, {
    fieldName: 'user_id',
    deleteRule: 'cascade',
  })
  @Index()
  user!: UserEntity;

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
