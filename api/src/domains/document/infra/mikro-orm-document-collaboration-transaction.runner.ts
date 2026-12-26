import { EntityManager } from '@mikro-orm/postgresql';
import { Injectable } from '@nestjs/common';
import { TeamspaceRepository } from '~/domains/teamspace/app/ports/teamspace.repository';
import { WorkspaceRepository } from '~/domains/workspace/app/ports/workspace.repository';
import type { DocumentCommandTransaction } from '../app/ports/document-command.repository';
import { DocumentCollaborationTransactionRunner } from '../app/ports/document-collaboration-transaction-runner';
import { DocumentSubdocContentService } from '../app/services/document-subdoc-content.service';
import { MikroOrmDocumentCollaborationRepository } from './mikro-orm-document-collaboration.repository';
import { MikroOrmDocumentCommandRepository } from './mikro-orm-document-command.repository';
import { MikroOrmDocumentSubdocReferenceRepository } from './mikro-orm-document-subdoc-reference.repository';

@Injectable()
export class MikroOrmDocumentCollaborationTransactionRunner
implements DocumentCollaborationTransactionRunner {
  constructor(
    private readonly entityManager: EntityManager,
    private readonly documentSubdocContentService: DocumentSubdocContentService,
    private readonly teamspaceRepository: TeamspaceRepository,
    private readonly workspaceRepository: WorkspaceRepository,
  ) {}

  run<T>(
    callback: (repositories: DocumentCommandTransaction) => Promise<T>,
  ): Promise<T> {
    return this.entityManager.transactional(async (transactionalEntityManager) =>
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
        subdocReferenceRepository: new MikroOrmDocumentSubdocReferenceRepository(
          transactionalEntityManager,
        ),
      }));
  }
}
