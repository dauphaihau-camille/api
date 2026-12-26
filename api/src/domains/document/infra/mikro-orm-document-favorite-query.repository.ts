import { EntityManager } from '@mikro-orm/postgresql';
import { Injectable } from '@nestjs/common';
import {
  DocumentFavoriteQueryRepository,
  type DocumentFavoriteSource,
} from '../app/ports/document-favorite-query.repository';
import { hasMeaningfulContent } from '../app/utils/document-content.util';
import { DocumentEntity } from './persistence/entities/document.entity';

@Injectable()
export class MikroOrmDocumentFavoriteQueryRepository
  extends DocumentFavoriteQueryRepository {
  constructor(private readonly entityManager: EntityManager) {
    super();
  }

  async findActiveFavoriteDocuments(
    documentIds: string[],
  ): Promise<DocumentFavoriteSource[]> {
    if (documentIds.length === 0) {
      return [];
    }

    const documents = await this.entityManager.fork().find(DocumentEntity, {
      id: { $in: documentIds },
      archivedAt: null,
    }, {
      populate: ['workspace', 'teamspace', 'parentDocument', 'ownerUser'],
    });
    const documentById = new Map(
      documents.map((document) => [document.id, document]),
    );

    return [...new Set(documentIds)].flatMap((documentId) => {
      const document = documentById.get(documentId);

      return document ? [this.toSource(document)] : [];
    });
  }

  private toSource(document: DocumentEntity): DocumentFavoriteSource {
    return {
      id: document.id,
      publicId: document.publicId,
      workspaceId: document.workspace.id,
      teamspaceId: document.teamspace?.id,
      teamspaceAccessMode: document.teamspace?.accessMode,
      parentDocumentId: document.parentDocument?.id,
      title: document.title,
      sortKey: document.sortKey,
      ownerUserId: document.ownerUser.id,
      hasContent: hasMeaningfulContent(document.contentJson),
    };
  }
}
