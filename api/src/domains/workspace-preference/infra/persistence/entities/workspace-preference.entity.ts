import {
  Entity, ManyToOne, Property, Unique, 
} from '@mikro-orm/core';
import { AbstractEntity } from '~/platform/persistence/abstract-entity';
import type { ExpandedDocumentIdsByScope } from '../../../app/workspace-preference.types';

export interface WorkspacePreferenceUserReference {
  id: string;
}

export interface WorkspacePreferenceWorkspaceReference {
  id: string;
}

@Entity({ tableName: 'workspace_user_preferences' })
@Unique({ properties: ['user', 'workspace'] })
export class WorkspacePreferenceEntity extends AbstractEntity {
  @ManyToOne('UserEntity', { fieldName: 'user_id' })
  user!: WorkspacePreferenceUserReference;

  @ManyToOne('WorkspaceEntity', { fieldName: 'workspace_id' })
  workspace!: WorkspacePreferenceWorkspaceReference;

  @Property({ fieldName: 'expanded_document_ids_by_scope', type: 'json' })
  expandedDocumentIdsByScope: ExpandedDocumentIdsByScope = {};

  @Property({ fieldName: 'last_active_at', type: 'timestamptz', nullable: true })
  lastActiveAt: Date | null = null;
}
