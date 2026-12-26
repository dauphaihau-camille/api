import {
  Entity,
  Enum,
  ManyToOne,
  Property,
  Unique,
} from '@mikro-orm/core';
import type { UserAvatarSourceType } from '~/domains/auth/domain/models/user-avatar';
import { AbstractEntity } from '~/platform/persistence/abstract-entity';
import { WorkspaceRole } from '../../../domain/enums/workspace-role.enum';
import { WorkspaceEntity } from './workspace.entity';

export interface WorkspaceMemberUserReference {
  id: string;
  email: string;
  displayName?: string;
  avatarSourceType?: UserAvatarSourceType;
  avatarSourceUrl?: string;
  avatarStorageKey?: string;
}

@Entity({ tableName: 'workspace_members' })
@Unique({ properties: ['workspace', 'user'] })
export class WorkspaceMemberEntity extends AbstractEntity {
  @Property({ fieldName: 'version', version: true })
  version = 1;

  @ManyToOne(() => WorkspaceEntity, { fieldName: 'workspace_id' })
  workspace!: WorkspaceEntity;

  @ManyToOne('UserEntity', { fieldName: 'user_id' })
  user!: WorkspaceMemberUserReference;

  @Enum({ items: () => WorkspaceRole, fieldName: 'role' })
  role!: WorkspaceRole;

  @Property({ fieldName: 'joined_at' })
  joinedAt = new Date();
}
