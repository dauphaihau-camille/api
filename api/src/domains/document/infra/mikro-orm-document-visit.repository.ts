import { EntityManager } from '@mikro-orm/postgresql';
import { Injectable } from '@nestjs/common';
import { UserRepository } from '~/domains/user/app/ports/user.repository';
import { getEntityReference } from '~/platform/persistence/entity-reference';
import { DocumentVisitRepository } from '../app/ports/document-visit.repository';
import type {
  UserReference,
  WorkspaceReference,
} from './persistence/entities/document-entity-references';
import { DocumentEntity } from './persistence/entities/document.entity';
import { DocumentVisitEntity } from './persistence/entities/document-visit.entity';

@Injectable()
export class MikroOrmDocumentVisitRepository implements DocumentVisitRepository {
  constructor(
    private readonly entityManager: EntityManager,
    private readonly userRepository: UserRepository,
  ) {}

  async findRecentVisit(input: { workspaceId: string; userId: string }): Promise<{ documentId: string } | null> {
    const visit = await this.entityManager.fork().findOne(DocumentVisitEntity, {
      workspace: input.workspaceId,
      user: input.userId,
      document: { archivedAt: null },
    }, {
      populate: ['document'],
      orderBy: { lastVisitedAt: 'desc' },
    });

    return visit ? { documentId: visit.document.id } : null;
  }

  async recordVisit(input: {
    documentId: string;
    workspaceId: string;
    userId: string;
  }): Promise<void> {
    const entityManager = this.entityManager.fork();
    const [userSummaries, existingVisit] = await Promise.all([
      this.userRepository.findSummariesByIds([input.userId]),
      entityManager.findOne(DocumentVisitEntity, {
        user: input.userId,
        document: input.documentId,
      }),
    ]);

    if (userSummaries.length === 0) {
      throw new Error(`User not found: ${input.userId}`);
    }

    const user = getEntityReference<UserReference>(entityManager, 'UserEntity', input.userId);
    const document = entityManager.getReference(DocumentEntity, input.documentId);
    const workspace = getEntityReference<WorkspaceReference>(
      entityManager,
      'WorkspaceEntity',
      input.workspaceId,
    );

    const visit = existingVisit ?? entityManager.create(DocumentVisitEntity, {
      workspace,
      document,
      user,
      lastVisitedAt: new Date(),
    });

    visit.workspace = workspace;
    visit.document = document;
    visit.user = user;
    visit.lastVisitedAt = new Date();

    await entityManager.persist(visit).flush();
  }
}
