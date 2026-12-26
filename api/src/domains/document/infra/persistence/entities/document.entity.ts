import {
  Entity,
  ManyToOne,
  Opt,
  Property,
  Unique,
} from '@mikro-orm/core';
import { randomBytes } from 'node:crypto';
import { AbstractEntity } from '~/platform/persistence/abstract-entity';
import type { TeamspaceReference, UserReference, WorkspaceReference } from './document-entity-references';

@Entity({ tableName: 'documents' })
@Unique({ properties: ['publicId'] })
export class DocumentEntity extends AbstractEntity {
  @Property({ fieldName: 'version', version: true })
  version = 1;

  @ManyToOne('WorkspaceEntity', { fieldName: 'workspace_id' })
  workspace!: WorkspaceReference;

  @ManyToOne('TeamspaceEntity', { fieldName: 'teamspace_id', nullable: true })
  teamspace?: TeamspaceReference;

  @ManyToOne(() => DocumentEntity, { fieldName: 'parent_document_id', nullable: true })
  parentDocument?: DocumentEntity;

  @Property({ fieldName: 'public_id' })
  publicId: Opt<string> = randomBytes(16).toString('hex');

  @Property({ fieldName: 'title' })
  title!: string;

  @Property({ fieldName: 'content_format' })
  contentFormat!: string;

  @Property({ fieldName: 'content_json', type: 'json' })
  contentJson!: unknown[];

  @Property({ fieldName: 'search_text' })
  searchText = '';

  @Property({ fieldName: 'sort_key' })
  sortKey = 0;

  @Property({ fieldName: 'archived_at', nullable: true })
  archivedAt?: Date;

  @Property({ fieldName: 'public_access_override', nullable: true })
  publicAccessOverride?: 'unpublished';

  @ManyToOne('UserEntity', { fieldName: 'created_by' })
  createdBy!: UserReference;

  @ManyToOne('UserEntity', { fieldName: 'owner_user_id' })
  ownerUser!: UserReference;

  @ManyToOne('UserEntity', { fieldName: 'updated_by' })
  updatedBy!: UserReference;
}
