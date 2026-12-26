import type { TeamspaceAccessMode } from '~/domains/teamspace/domain/enums/teamspace-access-mode.enum';
import type { TeamspaceMemberRole } from '~/domains/teamspace/domain/enums/teamspace-member-role.enum';

export interface FavoriteDocumentRecord {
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
}

export interface FavoriteRecord {
  id: string;
  workspaceId: string;
  createdAt: Date;
  document: FavoriteDocumentRecord;
}

export interface FavoriteReference {
  id: string;
}

export abstract class FavoriteRepository {
  abstract findFavoritesForWorkspace(input: {
    workspaceId: string;
    userId: string;
  }): Promise<FavoriteRecord[]>;

  abstract findTeamspaceMemberRolesForUser(input: {
    teamspaceIds: string[];
    userId: string;
  }): Promise<Map<string, TeamspaceMemberRole>>;

  abstract findActiveDocumentById(documentId: string): Promise<FavoriteDocumentRecord | null>;

  abstract findFavorite(input: {
    documentId: string;
    userId: string;
  }): Promise<FavoriteReference | null>;

  abstract createFavorite(input: {
    workspaceId: string;
    documentId: string;
    userId: string;
  }): Promise<FavoriteReference>;

  abstract removeFavorite(favorite: FavoriteReference): Promise<void>;

  abstract findFavoriteDocumentIds(input: {
    workspaceId: string;
    userId: string;
    documentIds: string[];
  }): Promise<string[]>;
}
