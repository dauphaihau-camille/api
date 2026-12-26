import { Entity, ManyToOne, Unique } from '@mikro-orm/core';
import { AbstractEntity } from '~/platform/persistence/abstract-entity';
import type { WorkspaceReference } from './document-entity-references';
import { DocumentEntity } from './document.entity';

@Entity({ tableName: 'document_subdoc_references' })
@Unique({ properties: ['sourceDocument', 'targetDocument'] })
export class DocumentSubdocReferenceEntity extends AbstractEntity {
  @ManyToOne('WorkspaceEntity', { fieldName: 'workspace_id' })
  workspace!: WorkspaceReference;

  @ManyToOne(() => DocumentEntity, { fieldName: 'source_document_id' })
  sourceDocument!: DocumentEntity;

  @ManyToOne(() => DocumentEntity, { fieldName: 'target_document_id' })
  targetDocument!: DocumentEntity;
}
