import { EntityManager } from '@mikro-orm/postgresql';
import { Injectable } from '@nestjs/common';
import { countContentBlocks } from '../app/utils/document-content.util';
import { DocumentBlockCountQueryRepository } from '../app/ports/document-block-count-query.repository';
import { DocumentEntity } from './persistence/entities/document.entity';

@Injectable()
export class MikroOrmDocumentBlockCountQueryRepository implements DocumentBlockCountQueryRepository {
  constructor(private readonly entityManager: EntityManager) {}

  async countWorkspaceBlocks(workspaceId: string): Promise<number> {
    const documents = await this.entityManager.fork().find(
      DocumentEntity,
      { workspace: workspaceId, archivedAt: null },
      { fields: ['contentJson'] },
    );

    return documents.reduce(
      (count, document) => count + countContentBlocks(document.contentJson),
      0,
    );
  }
}
