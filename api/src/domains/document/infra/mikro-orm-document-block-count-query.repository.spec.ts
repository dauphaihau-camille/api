import type { EntityManager } from '@mikro-orm/postgresql';
import { MikroOrmDocumentBlockCountQueryRepository } from './mikro-orm-document-block-count-query.repository';
import { DocumentEntity } from './persistence/entities/document.entity';

describe('MikroOrmDocumentBlockCountQueryRepository', () => {
  it('sums content blocks across non-archived workspace documents', async () => {
    const scopedEntityManager = {
      find: jest.fn().mockResolvedValue([
        {
          contentJson: [
            { type: 'paragraph', children: [{ type: 'text' }, { type: 'text' }] },
            { type: 'heading' },
          ],
        },
        {
          contentJson: [
            { type: 'paragraph' },
          ],
        },
      ]),
    };
    const entityManager = {
      fork: jest.fn().mockReturnValue(scopedEntityManager),
    } as unknown as EntityManager;
    const repository = new MikroOrmDocumentBlockCountQueryRepository(entityManager);

    await expect(repository.countWorkspaceBlocks('workspace-1')).resolves.toBe(5);

    expect(entityManager.fork).toHaveBeenCalledTimes(1);
    expect(scopedEntityManager.find).toHaveBeenCalledWith(
      DocumentEntity,
      { workspace: 'workspace-1', archivedAt: null },
      { fields: ['contentJson'] },
    );
  });

  it('returns zero when the workspace has no active documents', async () => {
    const entityManager = {
      fork: jest.fn().mockReturnValue({
        find: jest.fn().mockResolvedValue([]),
      }),
    } as unknown as EntityManager;
    const repository = new MikroOrmDocumentBlockCountQueryRepository(entityManager);

    await expect(repository.countWorkspaceBlocks('workspace-1')).resolves.toBe(0);
  });
});
