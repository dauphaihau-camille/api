import type {
  FavoriteDocumentAccessSummary,
  FavoriteDocumentSummary,
} from '../contracts/favorite.contract';
import type { FavoriteRecord } from '../ports/favorite.repository';

export function toFavoriteDocumentSummary(
  favorite: FavoriteRecord,
  input: {
    access: FavoriteDocumentAccessSummary;
    hasChildren: boolean;
  },
): FavoriteDocumentSummary {
  return {
    documentId: favorite.document.id,
    publicId: favorite.document.publicId,
    workspaceId: favorite.workspaceId,
    teamspaceId: favorite.document.teamspaceId,
    parentDocumentId: favorite.document.parentDocumentId,
    title: favorite.document.title,
    sortKey: favorite.document.sortKey,
    hasChildren: input.hasChildren,
    hasContent: favorite.document.hasContent,
    favoritedAt: favorite.createdAt,
    access: input.access,
  };
}
