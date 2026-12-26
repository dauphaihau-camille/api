import type { TeamspaceAccessMode } from '~/domains/teamspace/domain/enums/teamspace-access-mode.enum';

export type DocumentFavoriteSource = {
  id: string;
  publicId: string;
  workspaceId: string;
  teamspaceId?: string;
  teamspaceAccessMode?: TeamspaceAccessMode;
  parentDocumentId?: string;
  title: string;
  sortKey: number;
  ownerUserId: string;
  hasContent: boolean;
};

export abstract class DocumentFavoriteQueryRepository {
  abstract findActiveFavoriteDocuments(
    documentIds: string[],
  ): Promise<DocumentFavoriteSource[]>;
}
