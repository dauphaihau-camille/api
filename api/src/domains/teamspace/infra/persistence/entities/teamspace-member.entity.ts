import {
  Entity,
  Enum,
  ManyToOne,
  Property,
  Unique,
} from '@mikro-orm/core';
import { AbstractEntity } from '~/platform/persistence/abstract-entity';
import { TeamspaceMemberRole } from '../../../domain/enums/teamspace-member-role.enum';
import type { UserReference } from './teamspace-entity-references';
import { TeamspaceEntity } from './teamspace.entity';

@Entity({ tableName: 'teamspace_members' })
@Unique({ properties: ['teamspace', 'user'] })
export class TeamspaceMemberEntity extends AbstractEntity {
  @Property({ fieldName: 'version', version: true })
  version = 1;

  @ManyToOne(() => TeamspaceEntity, { fieldName: 'teamspace_id' })
  teamspace!: TeamspaceEntity;

  @ManyToOne('UserEntity', { fieldName: 'user_id' })
  user!: UserReference;

  @Enum({ items: () => TeamspaceMemberRole, fieldName: 'role' })
  role!: TeamspaceMemberRole;
}
