import { Injectable } from '@nestjs/common';
import { NotFoundError } from '@mikro-orm/core';
import { EntityManager } from '@mikro-orm/postgresql';
import { getEntityReference } from '~/platform/persistence/entity-reference';
import { DocumentFavoriteQueryRepository } from '~/domains/document/app/ports/document-favorite-query.repository';
import type { DocumentFavoriteSource } from '~/domains/document/app/ports/document-favorite-query.repository';
import type { TeamspaceMemberRole } from '~/domains/teamspace/domain/enums/teamspace-member-role.enum';
import { TeamspaceRepository } from '~/domains/teamspace/app/ports/teamspace.repository';
import { UserRepository } from '~/domains/user/app/ports/user.repository';
import type {
  FavoriteDocumentRecord,
  FavoriteRecord,
  FavoriteReference,
} from '../app/ports/favorite.repository';
import { FavoriteRepository } from '../app/ports/favorite.repository';
import {
  DocumentFavoriteEntity,
  type DocumentReference,
  type UserReference,
  type WorkspaceReference,
} from './persistence/entities/document-favorite.entity';

@Injectable()
export class MikroOrmFavoriteRepository implements FavoriteRepository {
  constructor(
    private readonly entityManager: EntityManager,
    private readonly documentFavoriteQueryRepository: DocumentFavoriteQueryRepository,
    private readonly teamspaceRepository: TeamspaceRepository,
    private readonly userRepository: UserRepository,
  ) {}

  async findFavoritesForWorkspace(input: {
    workspaceId: string;
    userId: string;
  }): Promise<FavoriteRecord[]> {
    const favorites = await this.entityManager.fork().find(DocumentFavoriteEntity, {
      workspace: input.workspaceId,
      user: input.userId,
    }, {
      orderBy: {
        createdAt: 'desc',
      },
    });

    const documentIds = favorites.map((favorite) => favorite.document.id);
    const documents = await this.documentFavoriteQueryRepository.findActiveFavoriteDocuments(
      documentIds,
    );
    const documentsById = new Map(documents.map((document) => [document.id, document]));

    return favorites.flatMap((favorite) => {
      const document = documentsById.get(favorite.document.id);

      return document
        ? [{
          id: favorite.id,
          workspaceId: favorite.workspace.id,
          createdAt: favorite.createdAt,
          document: toFavoriteDocumentRecord(document),
        }]
        : [];
    });
  }

  async findTeamspaceMemberRolesForUser(input: {
    teamspaceIds: string[];
    userId: string;
  }): Promise<Map<string, TeamspaceMemberRole>> {
    if (input.teamspaceIds.length === 0) {
      return new Map();
    }

    return this.teamspaceRepository.findMemberRolesForUser(input);
  }

  async findActiveDocumentById(documentId: string): Promise<FavoriteDocumentRecord | null> {
    const [document] = await this.documentFavoriteQueryRepository.findActiveFavoriteDocuments([
      documentId,
    ]);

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

  async findFavoriteDocumentIds(input: {
    workspaceId: string;
    userId: string;
    documentIds: string[];
  }): Promise<string[]> {
    if (input.documentIds.length === 0) {
      return [];
    }

    const favorites = await this.entityManager.fork().find(DocumentFavoriteEntity, {
      workspace: input.workspaceId,
      user: input.userId,
      document: { $in: input.documentIds },
    });

    return favorites.map((favorite) => favorite.document.id);
  }

  async createFavorite(input: {
    workspaceId: string;
    documentId: string;
    userId: string;
  }): Promise<FavoriteReference> {
    const users = await this.userRepository.findSummariesByIds([input.userId]);

    if (users.length === 0) {
      throw NotFoundError.findOneFailed('UserEntity', { id: input.userId });
    }

    const entityManager = this.entityManager.fork();
    const favorite = entityManager.create(DocumentFavoriteEntity, {
      workspace: getEntityReference<WorkspaceReference>(
        entityManager,
        'WorkspaceEntity',
        input.workspaceId,
      ),
      document: getEntityReference<DocumentReference>(
        entityManager,
        'DocumentEntity',
        input.documentId,
      ),
      user: getEntityReference<UserReference>(entityManager, 'UserEntity', input.userId),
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

function toFavoriteDocumentRecord(document: DocumentFavoriteSource): FavoriteDocumentRecord {
  return {
    id: document.id,
    publicId: document.publicId,
    workspaceId: document.workspaceId,
    teamspaceId: document.teamspaceId,
    teamspaceAccessMode: document.teamspaceAccessMode,
    parentDocumentId: document.parentDocumentId,
    title: document.title,
    sortKey: document.sortKey,
    ownerUserId: document.ownerUserId,
    hasContent: document.hasContent,
  };
}
