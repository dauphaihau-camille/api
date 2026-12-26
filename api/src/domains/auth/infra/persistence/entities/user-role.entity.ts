import {
  Entity, ManyToOne, Property, Unique, 
} from '@mikro-orm/core';
import { AbstractAuthEntity, type AuthUserReference } from './abstract-auth.entity';
import { RoleEntity } from './role.entity';

@Entity({ tableName: 'user_roles' })
@Unique({ properties: ['user', 'role'] })
export class UserRoleEntity extends AbstractAuthEntity {
  @ManyToOne('UserEntity', {
    fieldName: 'user_id',
    deleteRule: 'cascade',
  })
  user!: AuthUserReference;

  @ManyToOne(() => RoleEntity, {
    fieldName: 'role_id',
    deleteRule: 'cascade',
  })
  role!: RoleEntity;

  @Property({ fieldName: 'assigned_at' })
  assignedAt = new Date();
}
