import {
  Entity,
  ManyToOne,
  OneToOne,
  Unique,
} from '@mikro-orm/core';
import { AbstractEntity } from '~/platform/persistence/abstract-entity';

export interface PublishedDocumentWorkspaceReference {
  id: string;
}

export interface PublishedDocumentReference {
  id: string;
  archivedAt?: Date;
}

export interface PublishedDocumentPublisherReference {
  id: string;
}

@Entity({ tableName: 'published_documents' })
@Unique({ properties: ['document'] })
export class PublishedDocumentEntity extends AbstractEntity {
  @ManyToOne('WorkspaceEntity', { fieldName: 'workspace_id' })
  workspace!: PublishedDocumentWorkspaceReference;

  @OneToOne('DocumentEntity', { fieldName: 'document_id' })
  document!: PublishedDocumentReference;

  @ManyToOne('UserEntity', { fieldName: 'published_by' })
  publishedBy!: PublishedDocumentPublisherReference;
}
