import type { TeamspaceAccessMode } from '../../../teamspace/domain/enums/teamspace-access-mode.enum';
import type { TeamspaceMemberRole } from '../../../teamspace/domain/enums/teamspace-member-role.enum';

export type SearchDocumentRecord = {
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
  contentJson: unknown[];
  updatedBy: {
    displayName?: string;
    email: string;
  };
  updatedAt: Date;
};

export type SearchVisitedDocumentRecord = {
  document: SearchDocumentRecord;
  teamspaceMemberRole?: TeamspaceMemberRole;
  visitedAt: Date;
};

export type SearchMatchedDocumentRecord = {
  document: SearchDocumentRecord;
  matchedText?: string;
  teamspaceMemberRole?: TeamspaceMemberRole;
};

export abstract class SearchRepository {
  abstract findRecentVisitedDocuments(input: {
    workspaceId: string;
    userId: string;
    limit: number;
  }): Promise<SearchVisitedDocumentRecord[]>;

  abstract findMatchedDocuments(input: {
    workspaceId: string;
    userId: string;
    query: string;
    limit: number;
  }): Promise<SearchMatchedDocumentRecord[]>;

  abstract findAncestorTitles(parentDocumentId?: string): Promise<string[]>;
}
