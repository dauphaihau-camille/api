import {
  Entity, OneToOne, Property, Unique,
} from '@mikro-orm/core';
import { AbstractAuthEntity, type AuthUserReference } from './abstract-auth.entity';

@Entity({ tableName: 'user_credentials' })
export class UserCredentialEntity extends AbstractAuthEntity {
  @OneToOne('UserEntity', {
    owner: true,
    fieldName: 'user_id',
    deleteRule: 'cascade',
  })
  @Unique()
  user!: AuthUserReference;

  @Property({ fieldName: 'password_hash' })
  passwordHash!: string;

  @Property({ fieldName: 'password_updated_at' })
  passwordUpdatedAt = new Date();
}
