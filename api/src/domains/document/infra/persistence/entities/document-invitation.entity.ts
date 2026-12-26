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

@Entity({ tableName: 'document_invitations' })
@Unique({ properties: ['document', 'email'] })
export class DocumentInvitationEntity extends AbstractEntity {
  @Property({ fieldName: 'version', version: true })
  version = 1;

  @ManyToOne('WorkspaceEntity', { fieldName: 'workspace_id' })
  workspace!: WorkspaceReference;

  @ManyToOne(() => DocumentEntity, { fieldName: 'document_id' })
  document!: DocumentEntity;

  @Property({ fieldName: 'email' })
  email!: string;

  @Enum({ items: () => DocumentAccessGrantPermission, fieldName: 'permission' })
  permission!: DocumentAccessGrantPermission;

  @ManyToOne('UserEntity', { fieldName: 'invited_by' })
  invitedBy!: UserReference;

  @ManyToOne('UserEntity', {
    fieldName: 'accepted_by',
    nullable: true,
  })
  acceptedBy?: UserReference;

  @Property({ fieldName: 'accepted_at', nullable: true })
  acceptedAt?: Date;

  @Property({ fieldName: 'revoked_at', nullable: true })
  revokedAt?: Date;
}
