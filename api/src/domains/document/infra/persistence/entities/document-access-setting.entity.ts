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

@Entity({ tableName: 'document_access_settings' })
@Unique({ properties: ['document'] })
export class DocumentAccessSettingEntity extends AbstractEntity {
  @Property({ fieldName: 'version', version: true })
  version = 1;

  @ManyToOne('WorkspaceEntity', { fieldName: 'workspace_id' })
  workspace!: WorkspaceReference;

  @ManyToOne(() => DocumentEntity, { fieldName: 'document_id' })
  document!: DocumentEntity;

  @Enum({
    items: () => DocumentAccessGrantPermission,
    fieldName: 'workspace_member_permission',
    nullable: true,
  })
  workspaceMemberPermission?: DocumentAccessGrantPermission;

  @ManyToOne('UserEntity', { fieldName: 'updated_by' })
  updatedBy!: UserReference;
}
