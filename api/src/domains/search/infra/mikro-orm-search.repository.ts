import { Injectable } from '@nestjs/common';
import {
  DocumentSearchQueryRepository,
  type DocumentSearchSource,
} from '../../document/app/ports/document-search-query.repository';
import { TeamspaceRepository } from '../../teamspace/app/ports/teamspace.repository';
import type { TeamspaceMemberRole } from '../../teamspace/domain/enums/teamspace-member-role.enum';
import { UserRepository } from '../../user/app/ports/user.repository';
import type { UserSummary } from '../../user/app/user.types';
import {
  SearchRepository,
  type SearchDocumentRecord,
  type SearchMatchedDocumentRecord,
  type SearchVisitedDocumentRecord,
} from '../app/ports/search.repository';

@Injectable()
export class MikroOrmSearchRepository implements SearchRepository {
  constructor(
    private readonly documentSearchQueryRepository: DocumentSearchQueryRepository,
    private readonly teamspaceRepository: TeamspaceRepository,
    private readonly userRepository: UserRepository,
  ) {}

  async findRecentVisitedDocuments(input: {
    workspaceId: string;
    userId: string;
    limit: number;
  }): Promise<SearchVisitedDocumentRecord[]> {
    const visits = await this.documentSearchQueryRepository.findRecentVisitedDocuments(input);

    if (visits.length === 0) {
      return [];
    }

    const documents = visits.map((visit) => visit.document);
    const teamspaceMemberRolesByTeamspaceId = await this.findTeamspaceMemberRolesByTeamspaceId(
      input.userId,
      documents,
    );
    const usersById = await this.findUsersById(documents);

    return visits.map((visit) => ({
      document: this.toSearchDocumentRecord(visit.document, usersById),
      teamspaceMemberRole: visit.document.teamspace?.id
        ? teamspaceMemberRolesByTeamspaceId.get(visit.document.teamspace.id)
        : undefined,
      visitedAt: visit.visitedAt,
    }));
  }

  async findMatchedDocuments(input: {
    workspaceId: string;
    userId: string;
    query: string;
    limit: number;
  }): Promise<SearchMatchedDocumentRecord[]> {
    const matches = await this.documentSearchQueryRepository.findMatchedDocuments(input);

    if (matches.length === 0) {
      return [];
    }

    const documents = matches.map((match) => match.document);
    const teamspaceMemberRolesByTeamspaceId = await this.findTeamspaceMemberRolesByTeamspaceId(
      input.userId,
      documents,
    );
    const usersById = await this.findUsersById(documents);

    return matches.map((match) => ({
      document: this.toSearchDocumentRecord(match.document, usersById),
      matchedText: match.matchedText,
      teamspaceMemberRole: match.document.teamspace?.id
        ? teamspaceMemberRolesByTeamspaceId.get(match.document.teamspace.id)
        : undefined,
    }));
  }

  async findAncestorTitles(parentDocumentId?: string): Promise<string[]> {
    if (!parentDocumentId) {
      return [];
    }

    return this.documentSearchQueryRepository.findAncestorTitles(parentDocumentId);
  }

  private toSearchDocumentRecord(
    document: DocumentSearchSource,
    usersById: Map<string, UserSummary>,
  ): SearchDocumentRecord {
    const updatedBy = usersById.get(document.updatedByUserId);

    return {
      id: document.id,
      publicId: document.publicId,
      workspaceId: document.workspaceId,
      teamspace: document.teamspace
        ? {
          id: document.teamspace.id,
          name: document.teamspace.name,
          accessMode: document.teamspace.accessMode,
        }
        : undefined,
      parentDocumentId: document.parentDocumentId,
      ownerUserId: document.ownerUserId,
      title: document.title,
      contentJson: document.contentJson,
      updatedBy: {
        displayName: updatedBy?.displayName,
        email: updatedBy?.email ?? '',
      },
      updatedAt: document.updatedAt,
    };
  }

  private async findUsersById(
    documents: DocumentSearchSource[],
  ): Promise<Map<string, UserSummary>> {
    const userIds = Array.from(new Set(
      documents
        .map((document) => document.updatedByUserId)
        .filter((userId): userId is string => Boolean(userId)),
    ));

    if (userIds.length === 0) {
      return new Map();
    }

    const users = await this.userRepository.findSummariesByIds(userIds);

    return new Map(users.map((user) => [user.id, user]));
  }

  private async findTeamspaceMemberRolesByTeamspaceId(
    userId: string,
    documents: DocumentSearchSource[],
  ): Promise<Map<string, TeamspaceMemberRole>> {
    const teamspaceIds = Array.from(new Set(
      documents
        .map((document) => document.teamspace?.id)
        .filter((teamspaceId): teamspaceId is string => Boolean(teamspaceId)),
    ));

    if (teamspaceIds.length === 0) {
      return new Map();
    }

    return this.teamspaceRepository.findMemberRolesForUser({
      teamspaceIds,
      userId,
    });
  }
}
