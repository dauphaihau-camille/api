import { Injectable } from '@nestjs/common';
import { EntityManager } from '@mikro-orm/postgresql';
import { UserEntity } from '../../user/infra/persistence/entities/user.entity';
import { DocumentEntity } from '~/domains/document/infra/persistence/entities/document.entity';
import { hasMeaningfulContent } from '~/domains/document/app/utils/document-content.util';
import type { TeamspaceMemberRole } from '~/domains/teamspace/domain/enums/teamspace-member-role.enum';
import { TeamspaceMemberEntity } from '~/domains/teamspace/infra/persistence/entities/teamspace-member.entity';
import type {
  FavoriteDocumentRecord,
  FavoriteRecord,
  FavoriteReference,
} from '../app/ports/favorite.repository';
import { FavoriteRepository } from '../app/ports/favorite.repository';
import { DocumentFavoriteEntity } from './persistence/entities/document-favorite.entity';

@Injectable()
export class MikroOrmFavoriteRepository implements FavoriteRepository {
  constructor(private readonly entityManager: EntityManager) {}

  async findFavoritesForWorkspace(input: {
    workspaceId: string;
    userId: string;
  }): Promise<FavoriteRecord[]> {
    const favorites = await this.entityManager.fork().find(DocumentFavoriteEntity, {
      workspace: input.workspaceId,
      user: input.userId,
      document: {
        archivedAt: null,
      },
    }, {
      populate: ['document', 'document.teamspace', 'document.parentDocument', 'document.ownerUser'],
      orderBy: {
        createdAt: 'desc',
      },
    });

    return favorites.map((favorite) => ({
      id: favorite.id,
      workspaceId: favorite.workspace.id,
      createdAt: favorite.createdAt,
      document: toFavoriteDocumentRecord(favorite.document),
    }));
  }

  async findTeamspaceMemberRolesForUser(input: {
    teamspaceIds: string[];
    userId: string;
  }): Promise<Map<string, TeamspaceMemberRole>> {
    if (input.teamspaceIds.length === 0) {
      return new Map();
    }

    const teamspaceMembers = await this.entityManager.fork().find(
      TeamspaceMemberEntity,
      {
        teamspace: { $in: input.teamspaceIds },
        user: input.userId,
      },
      {
        populate: ['teamspace'],
      },
    );

    return new Map(
      teamspaceMembers.map((teamspaceMember) => [
        teamspaceMember.teamspace.id,
        teamspaceMember.role,
      ]),
    );
  }

  async findActiveDocumentById(documentId: string): Promise<FavoriteDocumentRecord | null> {
    const document = await this.entityManager.fork().findOne(DocumentEntity, {
      id: documentId,
      archivedAt: null,
    }, {
      populate: ['workspace', 'teamspace', 'parentDocument', 'ownerUser'],
    });

    return document ? toFavoriteDocumentRecord(document) : null;
  }

  async findFavorite(input: {
    documentId: string;
    userId: string;
  }): Promise<FavoriteReference | null> {
    const favorite = await this.entityManager.fork().findOne(DocumentFavoriteEntity, {
      document: input.documentId,
      user: input.userId,
    });

    return favorite ? { id: favorite.id } : null;
  }

  async createFavorite(input: {
    workspaceId: string;
    documentId: string;
    userId: string;
  }): Promise<FavoriteReference> {
    const entityManager = this.entityManager.fork();
    const user = await entityManager.findOneOrFail(UserEntity, { id: input.userId });
    const document = await entityManager.getReference(DocumentEntity, input.documentId);
    const favorite = entityManager.create(DocumentFavoriteEntity, {
      workspace: input.workspaceId,
      document,
      user,
    });

    await entityManager.persist(favorite).flush();

    return { id: favorite.id };
  }

  async removeFavorite(favorite: FavoriteReference): Promise<void> {
    const entityManager = this.entityManager.fork();
    const favoriteEntity = await entityManager.findOneOrFail(DocumentFavoriteEntity, {
      id: favorite.id,
    });

    await entityManager.remove(favoriteEntity).flush();
  }
}

function toFavoriteDocumentRecord(document: DocumentEntity): FavoriteDocumentRecord {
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
