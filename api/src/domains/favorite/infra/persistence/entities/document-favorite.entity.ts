import { Entity, ManyToOne, Unique } from '@mikro-orm/core';
import type { TeamspaceAccessMode } from '~/domains/teamspace/domain/enums/teamspace-access-mode.enum';
import { AbstractEntity } from '~/platform/persistence/abstract-entity';

export interface WorkspaceReference {
  id: string;
}

export interface DocumentReference {
  id: string;
  publicId: string;
  title: string;
  sortKey: number;
  contentJson: unknown[];
  archivedAt?: Date;
  workspace: {
    id: string;
  };
  teamspace?: {
    id: string;
    accessMode?: TeamspaceAccessMode;
  };
  parentDocument?: {
    id: string;
  };
  ownerUser: {
    id: string;
  };
}

export interface UserReference {
  id: string;
}

@Entity({ tableName: 'document_favorites' })
@Unique({ properties: ['user', 'document'] })
export class DocumentFavoriteEntity extends AbstractEntity {
  @ManyToOne('WorkspaceEntity', { fieldName: 'workspace_id' })
  workspace!: WorkspaceReference;

  @ManyToOne('DocumentEntity', { fieldName: 'document_id' })
  document!: DocumentReference;

  @ManyToOne('UserEntity', { fieldName: 'user_id' })
  user!: UserReference;
}
