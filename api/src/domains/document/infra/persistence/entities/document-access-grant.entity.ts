import {
  Entity,
  Enum,
  ManyToOne,
  Property,
  Unique,
} from '@mikro-orm/core';
import { AbstractEntity } from '~/platform/persistence/abstract-entity';
import { DocumentAccessGrantPermission } from '../../../domain/enums/document-access-grant-permission.enum';
import type { UserReference, WorkspaceReference } from './document-entity-references';
import { DocumentEntity } from './document.entity';

@Entity({ tableName: 'document_access_grants' })
@Unique({ properties: ['document', 'user'] })
export class DocumentAccessGrantEntity extends AbstractEntity {
  @Property({ fieldName: 'version', version: true })
  version = 1;

  @ManyToOne('WorkspaceEntity', { fieldName: 'workspace_id' })
  workspace!: WorkspaceReference;

  @ManyToOne(() => DocumentEntity, { fieldName: 'document_id' })
  document!: DocumentEntity;

  @ManyToOne('UserEntity', { fieldName: 'user_id' })
  user!: UserReference;

  @Enum({ items: () => DocumentAccessGrantPermission, fieldName: 'permission' })
  permission!: DocumentAccessGrantPermission;

  @ManyToOne('UserEntity', { fieldName: 'granted_by' })
  grantedBy!: UserReference;

  @Property({ fieldName: 'revoked_at', nullable: true })
  revokedAt?: Date;
}
