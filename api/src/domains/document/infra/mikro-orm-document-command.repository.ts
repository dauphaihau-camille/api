import { LockMode } from '@mikro-orm/core';
import { EntityManager } from '@mikro-orm/postgresql';
import { Injectable, Scope } from '@nestjs/common';
import { getEntityReference } from '~/platform/persistence/entity-reference';
import { TeamspaceRepository } from '~/domains/teamspace/app/ports/teamspace.repository';
import { WorkspaceRepository } from '~/domains/workspace/app/ports/workspace.repository';
import {
  DocumentCommandRepository,
  type CreateDocumentRecordInput,
  type DocumentCommandTransaction,
} from '../app/ports/document-command.repository';
import { DocumentSubdocContentService } from '../app/services/document-subdoc-content.service';
import { MikroOrmDocumentCollaborationRepository } from './mikro-orm-document-collaboration.repository';
import { MikroOrmDocumentSubdocReferenceRepository } from './mikro-orm-document-subdoc-reference.repository';
import type {
  TeamspaceReference,
  UserReference,
  WorkspaceReference,
} from './persistence/entities/document-entity-references';
import { DocumentEntity } from './persistence/entities/document.entity';

@Injectable({ scope: Scope.REQUEST })
export class MikroOrmDocumentCommandRepository implements DocumentCommandRepository {
  private readonly scopedEntityManager: EntityManager;

  constructor(
    private readonly entityManager: EntityManager,
    private readonly documentSubdocContentService: DocumentSubdocContentService,
    private readonly teamspaceRepository: TeamspaceRepository,
    private readonly workspaceRepository: WorkspaceRepository,
  ) {
    this.scopedEntityManager = entityManager.global ? entityManager.fork() : entityManager;
  }

  async findDocument(documentIdentifier: string): Promise<DocumentEntity | null> {
    return this.scopedEntityManager.findOne(DocumentEntity, {
      $or: [{ id: documentIdentifier }, { publicId: documentIdentifier }],
    }, {
      populate: ['workspace', 'teamspace', 'parentDocument', 'createdBy', 'ownerUser', 'updatedBy'],
    });
  }

  async findTeamspaceByIdInWorkspace(teamspaceId: string, workspaceId: string) {
    const teamspace = await this.teamspaceRepository.findById(teamspaceId);

    if (!teamspace || teamspace.workspaceId !== workspaceId) {
      return null;
    }

    return {
      id: teamspace.id,
      name: teamspace.name,
      description: teamspace.description,
    };
  }

  createDocument(input: CreateDocumentRecordInput): DocumentEntity {
    return this.scopedEntityManager.create(DocumentEntity, {
      workspace: getEntityReference<WorkspaceReference>(
        this.scopedEntityManager,
        'WorkspaceEntity',
        input.workspaceId,
      ),
      teamspace: input.teamspaceId
        ? getEntityReference<TeamspaceReference>(
          this.scopedEntityManager,
          'TeamspaceEntity',
          input.teamspaceId,
        )
        : undefined,
      parentDocument: input.parentDocumentId
        ? this.scopedEntityManager.getReference(DocumentEntity, input.parentDocumentId)
        : undefined,
      title: input.title,
      contentFormat: input.contentFormat,
      contentJson: input.contentJson,
      searchText: input.searchText,
      sortKey: input.sortKey,
      createdBy: getEntityReference<UserReference>(
        this.scopedEntityManager,
        'UserEntity',
        input.createdByUserId,
      ),
      ownerUser: getEntityReference<UserReference>(
        this.scopedEntityManager,
        'UserEntity',
        input.ownerUserId,
      ),
      updatedBy: getEntityReference<UserReference>(
        this.scopedEntityManager,
        'UserEntity',
        input.updatedByUserId,
      ),
    });
  }

  assignUpdatedByUser(document: DocumentEntity, userId: string): void {
    document.updatedBy = getEntityReference<UserReference>(
      this.scopedEntityManager,
      'UserEntity',
      userId,
    );
  }

  async saveDocument(document: DocumentEntity): Promise<void> {
    await this.scopedEntityManager.persist(document).flush();
  }

  async saveDocuments(documents: DocumentEntity[]): Promise<void> {
    await this.scopedEntityManager.persist(documents).flush();
  }

  async removeDocuments(documents: DocumentEntity[]): Promise<void> {
    await this.scopedEntityManager.remove(documents).flush();
  }

  async flush(): Promise<void> {
    await this.scopedEntityManager.flush();
  }

  async lockDocumentVersion(document: DocumentEntity, version: number): Promise<void> {
    await this.scopedEntityManager.lock(document, LockMode.OPTIMISTIC, version);
  }

  async withTransaction<T>(callback: (repositories: DocumentCommandTransaction) => Promise<T>): Promise<T> {
    return this.scopedEntityManager.transactional(async (transactionalEntityManager) =>
      callback({
        commandRepository: new MikroOrmDocumentCommandRepository(
          transactionalEntityManager,
          this.documentSubdocContentService,
          this.teamspaceRepository,
          this.workspaceRepository,
        ),
        collaborationRepository: new MikroOrmDocumentCollaborationRepository(
          transactionalEntityManager,
          this.workspaceRepository,
          this.teamspaceRepository,
        ),
        subdocReferenceRepository: new MikroOrmDocumentSubdocReferenceRepository(transactionalEntityManager),
      }));
  }
}
