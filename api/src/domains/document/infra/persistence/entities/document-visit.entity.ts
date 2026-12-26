import {
  Entity, ManyToOne, Property, Unique, 
} from '@mikro-orm/core';
import { AbstractEntity } from '~/platform/persistence/abstract-entity';
import type { UserReference, WorkspaceReference } from './document-entity-references';
import { DocumentEntity } from './document.entity';

@Entity({ tableName: 'document_visits' })
@Unique({ properties: ['user', 'document'] })
export class DocumentVisitEntity extends AbstractEntity {
  @ManyToOne('WorkspaceEntity', { fieldName: 'workspace_id' })
  workspace!: WorkspaceReference;

  @ManyToOne(() => DocumentEntity, { fieldName: 'document_id' })
  document!: DocumentEntity;

  @ManyToOne('UserEntity', { fieldName: 'user_id' })
  user!: UserReference;

  @Property({ fieldName: 'last_visited_at' })
  lastVisitedAt = new Date();
}
