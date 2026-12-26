import { EntityManager } from '@mikro-orm/postgresql';
import { Injectable } from '@nestjs/common';
import { getEntityReference } from '~/platform/persistence/entity-reference';
import {
  DocumentPublishQueryRepository,
  type DocumentPublishSource,
} from '../../document/app/ports/document-publish-query.repository';
import { UserRepository } from '../../user/app/ports/user.repository';
import type {
  PublicBreadcrumbItem,
  PublicDocumentSummary,
  PublishableDocument,
  PublishedDocumentRecord,
} from '../app/publish.types';
import { PublishRepository } from '../app/ports/publish.repository';
import { collectReferencedSubdocIds, withPublishedSubdocTargets } from '../app/utils/public-document-content.util';
import { filterCascadePublishedDocuments } from '../app/utils/publish-subtree.util';
import {
  PublishedDocumentEntity,
  type PublishedDocumentPublisherReference,
  type PublishedDocumentReference,
  type PublishedDocumentWorkspaceReference,
} from './persistence/entities/published-document.entity';

@Injectable()
export class MikroOrmPublishRepository implements PublishRepository {
  constructor(
    private readonly entityManager: EntityManager,
    private readonly documentPublishQueryRepository: DocumentPublishQueryRepository,
    private readonly userRepository: UserRepository,
  ) {}

  async findDocument(documentId: string): Promise<PublishableDocument | null> {
    const document = await this.documentPublishQueryRepository.findPublishableDocument(
      documentId,
    );

    return document ? this.toPublishableDocument(document) : null;
  }

  async findPublishedDocumentByDocumentId(
    documentId: string,
  ): Promise<PublishedDocumentRecord | null> {
    const publishedDocument = await this.entityManager.fork().findOne(PublishedDocumentEntity, {
      document: documentId,
    });

    if (!publishedDocument) {
      return null;
    }

    const document = await this.documentPublishQueryRepository.findDocumentById(documentId);

    return this.toPublishedDocumentRecord(publishedDocument, document?.archivedAt);
  }

  async findPublishedDocumentById(
    publishedDocumentId: string,
  ): Promise<PublishedDocumentRecord | null> {
    const publishedDocument = await this.entityManager.fork().findOne(PublishedDocumentEntity, {
      id: publishedDocumentId,
    });

    if (!publishedDocument) {
      return null;
    }

    const document = await this.documentPublishQueryRepository.findDocumentById(
      publishedDocument.document.id,
    );

    return this.toPublishedDocumentRecord(publishedDocument, document?.archivedAt);
  }

  async publishDocument(
    documentId: string,
    userId: string,
  ): Promise<{ publishedDocument: PublishedDocumentRecord; created: boolean }> {
    const entityManager = this.entityManager.fork();

    const rootDocument = await this.documentPublishQueryRepository.findDocumentById(documentId);

    if (!rootDocument) {
      throw new Error(`Cannot publish missing document ${documentId}.`);
    }

    const subtree = await this.documentPublishQueryRepository.findSubtreeDocuments({
      workspaceId: rootDocument.workspaceId,
      rootDocumentId: documentId,
      activeOnly: true,
    });
    const [actor] = await this.userRepository.findSummariesByIds([userId]);
    const resolvedRootDocument = subtree[0];

    if (!actor) {
      throw new Error(`User not found: ${userId}`);
    }

    if (!resolvedRootDocument) {
      throw new Error(`Cannot publish missing document subtree for ${documentId}.`);
    }

    await this.documentPublishQueryRepository.clearPublicAccessOverride(documentId);
    resolvedRootDocument.publicAccessOverride = undefined;

    const publishableDocuments = filterCascadePublishedDocuments(
      subtree.map((item) => this.toPublishSubtreeDocument(item)),
    );
    const existingPublishedDocuments = await entityManager.find(PublishedDocumentEntity, {
      document: { $in: publishableDocuments.map((item) => item.id) },
    });
    const existingPublishedDocumentByDocumentId = new Map(
      existingPublishedDocuments.map((item) => [item.document.id, item]),
    );
    let rootPublishedDocument = existingPublishedDocumentByDocumentId.get(resolvedRootDocument.id) ?? null;
    let rootCreated = false;

    for (const subtreeDocument of publishableDocuments) {
      const existingPublishedDocument =
        existingPublishedDocumentByDocumentId.get(subtreeDocument.id);

      if (existingPublishedDocument) {
        if (subtreeDocument.id === resolvedRootDocument.id) {
          rootPublishedDocument = existingPublishedDocument;
        }
        continue;
      }

      const publishedDocument = entityManager.create(PublishedDocumentEntity, {
        workspace: getEntityReference<PublishedDocumentWorkspaceReference>(
          entityManager,
          'WorkspaceEntity',
          subtreeDocument.workspaceId,
        ),
        document: getEntityReference<PublishedDocumentReference>(
          entityManager,
          'DocumentEntity',
          subtreeDocument.id,
        ),
        publishedBy: getEntityReference<PublishedDocumentPublisherReference>(
          entityManager,
          'UserEntity',
          actor.id,
        ),
      });
      entityManager.persist(publishedDocument);

      if (subtreeDocument.id === resolvedRootDocument.id) {
        rootPublishedDocument = publishedDocument;
        rootCreated = true;
      }
    }

    await entityManager.flush();

    if (!rootPublishedDocument) {
      throw new Error(`Failed to resolve published document for ${documentId}.`);
    }

    return {
      publishedDocument: this.toPublishedDocumentRecord(
        rootPublishedDocument,
        resolvedRootDocument.archivedAt,
      ),
      created: rootCreated,
    };
  }

  async unpublishDocument(documentId: string): Promise<PublishedDocumentRecord | null> {
    const rootDocument = await this.documentPublishQueryRepository.findDocumentById(documentId);

    if (!rootDocument) {
      return null;
    }

    await this.documentPublishQueryRepository.markDocumentUnpublished(documentId);

    const subtree = await this.documentPublishQueryRepository.findSubtreeDocuments({
      workspaceId: rootDocument.workspaceId,
      rootDocumentId: documentId,
    });
    const entityManager = this.entityManager.fork();
    const publishedDocuments = await entityManager.find(PublishedDocumentEntity, {
      document: { $in: subtree.map((item) => item.id) },
    });
    const rootPublishedDocument =
      publishedDocuments.find((item) => item.document.id === documentId) ?? null;

    if (publishedDocuments.length > 0) {
      entityManager.remove(publishedDocuments);
    }

    await entityManager.flush();

    return rootPublishedDocument
      ? this.toPublishedDocumentRecord(rootPublishedDocument, rootDocument.archivedAt)
      : null;
  }

  async buildPublicDocumentSummary(
    publishedDocumentId: string,
  ): Promise<PublicDocumentSummary> {
    const entityManager = this.entityManager.fork();
    const publishedDocument = await entityManager.findOneOrFail(PublishedDocumentEntity, {
      id: publishedDocumentId,
    });
    const document = await this.documentPublishQueryRepository.findDocumentById(
      publishedDocument.document.id,
    );

    if (!document) {
      throw new Error(`Document not found: ${publishedDocument.document.id}`);
    }

    const breadcrumb = await this.findPublicBreadcrumb(document.id);
    const referencedSubdocIds = collectReferencedSubdocIds(document.contentJson);
    const publishedSubdocuments = referencedSubdocIds.length === 0
      ? []
      : await entityManager.find(PublishedDocumentEntity, {
        document: { $in: referencedSubdocIds },
      });
    const publishedSubdocIdByDocumentId = new Map(
      publishedSubdocuments.map((item) => [item.document.id, item.id]),
    );

    return {
      id: document.id,
      publishedDocumentId: publishedDocument.id,
      title: document.title,
      contentFormat: document.contentFormat as 'blocknote_v1',
      content: withPublishedSubdocTargets(document.contentJson, publishedSubdocIdByDocumentId),
      breadcrumb,
      publishedAt: publishedDocument.createdAt,
      updatedAt: document.updatedAt,
    };
  }

  async findPublicBreadcrumb(documentId: string): Promise<PublicBreadcrumbItem[]> {
    const entityManager = this.entityManager.fork();
    const orderedDocuments = await this.documentPublishQueryRepository.findBreadcrumbDocuments(
      documentId,
    );
    const publishedDocuments = await entityManager.find(PublishedDocumentEntity, {
      document: { $in: orderedDocuments.map((item) => item.id) },
    });
    const publishedDocumentByDocumentId = new Map(
      publishedDocuments.map((item) => [item.document.id, item]),
    );

    return orderedDocuments.flatMap((item) => {
      const publishedItem = publishedDocumentByDocumentId.get(item.id);

      if (!publishedItem) {
        return [];
      }

      return [{
        id: item.id,
        title: item.title,
        publishedDocumentId: publishedItem.id,
        publicPath: `/share/${publishedItem.id}`,
      }];
    });
  }

  private toPublishSubtreeDocument(document: DocumentPublishSource) {
    return {
      ...document,
      parentDocument: document.parentDocumentId ? { id: document.parentDocumentId } : undefined,
    };
  }

  private toPublishableDocument(document: DocumentPublishSource): PublishableDocument {
    return {
      id: document.id,
      workspaceId: document.workspaceId,
      ownerUserId: document.ownerUserId,
      teamspaceId: document.teamspaceId,
    };
  }

  private toPublishedDocumentRecord(
    publishedDocument: PublishedDocumentEntity,
    archivedAt?: Date | null,
  ): PublishedDocumentRecord {
    return {
      id: publishedDocument.id,
      documentId: publishedDocument.document.id,
      archivedAt,
      createdAt: publishedDocument.createdAt,
    };
  }
}
