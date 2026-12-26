export type DocumentPublishSource = {
  id: string;
  workspaceId: string;
  ownerUserId: string;
  teamspaceId?: string;
  publicId: string;
  title: string;
  contentFormat: string;
  contentJson: unknown[];
  archivedAt?: Date;
  publicAccessOverride?: 'unpublished';
  parentDocumentId?: string;
  createdAt: Date;
  updatedAt: Date;
};

export abstract class DocumentPublishQueryRepository {
  abstract findPublishableDocument(
    documentId: string,
  ): Promise<DocumentPublishSource | null>;

  abstract findDocumentById(
    documentId: string,
  ): Promise<DocumentPublishSource | null>;

  abstract findSubtreeDocuments(input: {
    workspaceId: string;
    rootDocumentId: string;
    activeOnly?: boolean;
  }): Promise<DocumentPublishSource[]>;

  abstract findBreadcrumbDocuments(
    documentId: string,
  ): Promise<DocumentPublishSource[]>;

  abstract clearPublicAccessOverride(documentId: string): Promise<void>;

  abstract markDocumentUnpublished(documentId: string): Promise<void>;
}
