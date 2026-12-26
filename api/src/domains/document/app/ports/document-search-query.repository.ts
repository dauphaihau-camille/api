import type { TeamspaceAccessMode } from '~/domains/teamspace/domain/enums/teamspace-access-mode.enum';

export type DocumentSearchSource = {
  id: string;
  publicId: string;
  workspaceId: string;
  teamspace?: {
    id: string;
    name: string;
    accessMode: TeamspaceAccessMode;
  };
  parentDocumentId?: string;
  ownerUserId: string;
  title: string;
  searchText: string;
  contentJson: unknown[];
  updatedByUserId: string;
  updatedAt: Date;
};

export type DocumentSearchVisitedSource = {
  document: DocumentSearchSource;
  visitedAt: Date;
};

export type DocumentSearchMatchedSource = {
  document: DocumentSearchSource;
  matchedText?: string;
};

export abstract class DocumentSearchQueryRepository {
  abstract findRecentVisitedDocuments(input: {
    workspaceId: string;
    userId: string;
    limit: number;
  }): Promise<DocumentSearchVisitedSource[]>;

  abstract findMatchedDocuments(input: {
    workspaceId: string;
    userId: string;
    query: string;
    limit: number;
  }): Promise<DocumentSearchMatchedSource[]>;

  abstract findAncestorTitles(parentDocumentId?: string): Promise<string[]>;
}
