import type { EntityManager } from '@mikro-orm/postgresql';
import type { AuthenticatedUser } from '~/domains/auth/app/auth.types';
import { UserStatus } from '~/domains/auth/domain/enums/user-status.enum';
import type { FavoriteRepository } from '~/domains/favorite/app/ports/favorite.repository';
import type { PublishRepository } from '~/domains/publish/app/ports/publish.repository';
import { WorkspaceRole } from '~/domains/workspace/domain/enums/workspace-role.enum';
import type { WorkspaceRepository } from '~/domains/workspace/app/ports/workspace.repository';
import { DocumentAccessResolver } from '../app/policies/document-access.resolver';
import { DocumentAccessGrantPermission } from '../domain/enums/document-access-grant-permission.enum';
import { MikroOrmDocumentDetailQueryRepository } from './mikro-orm-document-detail-query.repository';
import { DocumentAccessSettingEntity } from './persistence/entities/document-access-setting.entity';
import { DocumentEntity } from './persistence/entities/document.entity';

type MockScopedEntityManager = {
  count: jest.Mock;
  find: jest.Mock;
  findOne: jest.Mock;
  getConnection: jest.Mock;
};

type RepositoryMocks = {
  repository: MikroOrmDocumentDetailQueryRepository;
  workspaceRepository: {
    findWorkspaceAccess: jest.Mock;
  };
  favoriteRepository: {
    findFavorite: jest.Mock;
  };
  publishRepository: {
    findPublishedDocumentByDocumentId: jest.Mock;
  };
};

describe('MikroOrmDocumentDetailQueryRepository', () => {
  const currentUser: AuthenticatedUser = {
    userId: 'user-1',
    email: 'user@example.com',
    status: UserStatus.ACTIVE,
    sessionId: 'session-1',
    roles: [],
    permissions: [],
  };

  it('returns document detail through an inherited parent grant using one fork', async () => {
    const { entityManager, scopedEntityManager } = createEntityManager();
    const { repository, workspaceRepository } = createRepository(entityManager);
    workspaceRepository.findWorkspaceAccess.mockResolvedValue({
      membership: { role: WorkspaceRole.MEMBER },
    });
    const document = createDocument({
      id: 'child-document',
      ownerUser: { id: 'another-user' } as DocumentEntity['ownerUser'],
      parentDocument: { id: 'parent-document' } as DocumentEntity,
    });
    const parentGrant = {
      document: { id: 'parent-document' },
      permission: DocumentAccessGrantPermission.VIEW,
    };

    scopedEntityManager.findOne.mockImplementation((entity: unknown) => {
      if (entity === DocumentEntity) {
        return Promise.resolve(document);
      }

      if (entity === DocumentAccessSettingEntity) {
        return Promise.resolve(null);
      }

      return Promise.resolve(null);
    });
    scopedEntityManager.find.mockResolvedValue([parentGrant]);
    scopedEntityManager.count.mockResolvedValue(1);
    scopedEntityManager.getConnection.mockReturnValue({
      execute: jest.fn().mockResolvedValue([
        {
          depth: 0,
          id: 'parent-document',
          publicId: 'parent-public-id',
          title: 'Parent document',
        },
      ]),
    });

    const result = await repository.findDocumentDetail({
      documentId: 'child-document',
      currentUser,
    });

    expect(entityManager.fork).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({
      id: 'child-document',
      parentDocumentId: 'parent-document',
      breadcrumb: [
        {
          id: 'parent-document',
          publicId: 'parent-public-id',
          title: 'Parent document',
        },
      ],
      access: {
        scope: 'shared',
        permission: 'view',
        canView: true,
        canEdit: false,
        canManage: false,
      },
      collaboration: {
        enabled: true,
        mode: 'view',
        showPresence: true,
      },
    });
  });

  it('returns null for a private document owned by another user', async () => {
    const { entityManager, scopedEntityManager } = createEntityManager();
    const { repository } = createRepository(entityManager);
    const document = createDocument({
      id: 'private-document',
      ownerUser: { id: 'another-user' } as DocumentEntity['ownerUser'],
    });

    scopedEntityManager.findOne.mockImplementation((entity: unknown) => {
      if (entity === DocumentEntity) {
        return Promise.resolve(document);
      }

      return Promise.resolve(null);
    });
    scopedEntityManager.find.mockResolvedValue([]);
    scopedEntityManager.count.mockResolvedValue(0);
    scopedEntityManager.getConnection.mockReturnValue({
      execute: jest.fn().mockResolvedValue([]),
    });

    await expect(repository.findDocumentDetail({
      documentId: 'private-document',
      currentUser,
    })).resolves.toBeNull();
  });

  it('returns AI source documents in request order from one batched document lookup', async () => {
    const { entityManager, scopedEntityManager } = createEntityManager();
    const { repository } = createRepository(entityManager);
    const firstDocument = createDocument({
      id: 'document-1',
      publicId: 'public-document-1',
      title: 'First document',
      contentJson: [{ type: 'paragraph', content: [{ type: 'text', text: 'First' }] }],
    });
    const secondDocument = createDocument({
      id: 'document-2',
      publicId: 'public-document-2',
      title: 'Second document',
      contentJson: [{ type: 'paragraph', content: [{ type: 'text', text: 'Second' }] }],
    });
    const execute = jest.fn().mockResolvedValue([]);

    scopedEntityManager.find.mockImplementation((entity: unknown) => {
      if (entity === DocumentEntity) {
        return Promise.resolve([secondDocument, firstDocument]);
      }

      return Promise.resolve([]);
    });
    scopedEntityManager.getConnection.mockReturnValue({ execute });

    const result = await repository.findDocumentDetailsForAiSource({
      documentIds: ['public-document-1', 'document-2'],
      currentUser,
    });

    expect(entityManager.fork).toHaveBeenCalledTimes(1);
    expect(scopedEntityManager.find).toHaveBeenCalledWith(
      DocumentEntity,
      {
        $or: [
          { id: { $in: ['public-document-1', 'document-2'] } },
          { publicId: { $in: ['public-document-1', 'document-2'] } },
        ],
      },
      {
        populate: ['workspace', 'teamspace', 'parentDocument', 'ownerUser'],
      },
    );
    expect(execute).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining('where child.id = any(array[?]::uuid[])'),
      [['document-1', 'document-2'], 100],
    );
    expect(execute).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining('document_id = any(array[?]::uuid[])'),
      [['document-1', 'document-2']],
    );
    expect(result).toEqual([
      {
        id: 'document-1',
        workspaceId: 'workspace-1',
        title: 'First document',
        content: firstDocument.contentJson,
      },
      {
        id: 'document-2',
        workspaceId: 'workspace-1',
        title: 'Second document',
        content: secondDocument.contentJson,
      },
    ]);
  });
});

function createRepository(entityManager: EntityManager): RepositoryMocks {
  const workspaceRepository = {
    findWorkspaceAccess: jest.fn().mockResolvedValue(null),
  };
  const favoriteRepository = {
    findFavorite: jest.fn().mockResolvedValue(null),
  };
  const publishRepository = {
    findPublishedDocumentByDocumentId: jest.fn().mockResolvedValue(null),
  };

  return {
    repository: new MikroOrmDocumentDetailQueryRepository(
      entityManager,
      new DocumentAccessResolver(),
      workspaceRepository as unknown as WorkspaceRepository,
      favoriteRepository as unknown as FavoriteRepository,
      publishRepository as unknown as PublishRepository,
    ),
    workspaceRepository,
    favoriteRepository,
    publishRepository,
  };
}

function createEntityManager(): {
  entityManager: EntityManager;
  scopedEntityManager: MockScopedEntityManager;
} {
  const scopedEntityManager: MockScopedEntityManager = {
    count: jest.fn(),
    find: jest.fn(),
    findOne: jest.fn(),
    getConnection: jest.fn(),
  };
  const entityManager = {
    fork: jest.fn().mockReturnValue(scopedEntityManager),
  } as unknown as EntityManager;

  return {
    entityManager,
    scopedEntityManager,
  };
}

function createDocument(overrides: Partial<DocumentEntity> = {}): DocumentEntity {
  return {
    id: 'document-1',
    publicId: 'public-document-1',
    version: 1,
    workspace: { id: 'workspace-1' },
    teamspace: undefined,
    parentDocument: undefined,
    title: 'Document 1',
    contentFormat: 'blocknote_v1',
    contentJson: [],
    sortKey: 1,
    archivedAt: undefined,
    createdBy: { id: 'user-1' },
    ownerUser: { id: 'user-1' },
    updatedBy: {
      displayName: 'Editor',
      email: 'editor@example.com',
    },
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-02T00:00:00.000Z'),
    ...overrides,
  } as DocumentEntity;
}
