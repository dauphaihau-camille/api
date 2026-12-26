import { EntityManager } from '@mikro-orm/postgresql';
import { Injectable } from '@nestjs/common';
import {
  DocumentPublishQueryRepository,
  type DocumentPublishSource,
} from '../app/ports/document-publish-query.repository';
import { DocumentEntity } from './persistence/entities/document.entity';

@Injectable()
export class MikroOrmDocumentPublishQueryRepository
  extends DocumentPublishQueryRepository {
  constructor(private readonly entityManager: EntityManager) {
    super();
  }

  async findPublishableDocument(
    documentId: string,
  ): Promise<DocumentPublishSource | null> {
    return this.findDocumentById(documentId);
  }

  async findDocumentById(
    documentId: string,
  ): Promise<DocumentPublishSource | null> {
    const document = await this.entityManager.fork().findOne(
      DocumentEntity,
      { id: documentId },
      {
        populate: ['workspace', 'teamspace', 'parentDocument', 'ownerUser'],
      },
    );

    return document ? this.toSource(document) : null;
  }

  async findSubtreeDocuments(input: {
    workspaceId: string;
    rootDocumentId: string;
    activeOnly?: boolean;
  }): Promise<DocumentPublishSource[]> {
    const entityManager = this.entityManager.fork();
    const rootDocument = await entityManager.findOne(DocumentEntity, {
      id: input.rootDocumentId,
      workspace: input.workspaceId,
      ...(input.activeOnly ? { archivedAt: null } : {}),
    }, {
      populate: ['workspace', 'teamspace', 'parentDocument', 'ownerUser'],
    });

    if (!rootDocument) {
      return [];
    }

    const subtree = [rootDocument];
    let parentDocumentIds = [rootDocument.id];

    while (parentDocumentIds.length > 0) {
      const children = await entityManager.find(DocumentEntity, {
        workspace: input.workspaceId,
        parentDocument: { $in: parentDocumentIds },
        ...(input.activeOnly ? { archivedAt: null } : {}),
      }, {
        populate: ['workspace', 'teamspace', 'parentDocument', 'ownerUser'],
        orderBy: { sortKey: 'asc', createdAt: 'asc' },
      });

      if (children.length === 0) {
        break;
      }

      subtree.push(...children);
      parentDocumentIds = children.map((item) => item.id);
    }

    return subtree.map((document) => this.toSource(document));
  }

  async findBreadcrumbDocuments(
    documentId: string,
  ): Promise<DocumentPublishSource[]> {
    const entityManager = this.entityManager.fork();
    const breadcrumbDocuments: DocumentEntity[] = [];
    let currentDocument = await entityManager.findOne(DocumentEntity, {
      id: documentId,
    }, {
      populate: ['workspace', 'teamspace', 'parentDocument', 'ownerUser'],
    });

    while (currentDocument) {
      breadcrumbDocuments.push(currentDocument);

      if (!currentDocument.parentDocument?.id) {
        break;
      }

      currentDocument = await entityManager.findOne(DocumentEntity, {
        id: currentDocument.parentDocument.id,
      }, {
        populate: ['workspace', 'teamspace', 'parentDocument', 'ownerUser'],
      });
    }

    return breadcrumbDocuments.reverse().map((document) => this.toSource(document));
  }

  async clearPublicAccessOverride(documentId: string): Promise<void> {
    const entityManager = this.entityManager.fork();
    const document = await entityManager.findOne(DocumentEntity, {
      id: documentId,
    });

    if (!document) {
      return;
    }

    document.publicAccessOverride = undefined;
    await entityManager.persist(document).flush();
  }

  async markDocumentUnpublished(documentId: string): Promise<void> {
    const entityManager = this.entityManager.fork();
    const document = await entityManager.findOne(DocumentEntity, {
      id: documentId,
    });

    if (!document) {
      return;
    }

    document.publicAccessOverride = 'unpublished';
    await entityManager.persist(document).flush();
  }

  private toSource(document: DocumentEntity): DocumentPublishSource {
    return {
      id: document.id,
      workspaceId: document.workspace.id,
      ownerUserId: document.ownerUser.id,
      teamspaceId: document.teamspace?.id,
      publicId: document.publicId,
      title: document.title,
      contentFormat: document.contentFormat,
      contentJson: document.contentJson,
      archivedAt: document.archivedAt,
      publicAccessOverride: document.publicAccessOverride,
      parentDocumentId: document.parentDocument?.id,
      createdAt: document.createdAt,
      updatedAt: document.updatedAt,
    };
  }
}
