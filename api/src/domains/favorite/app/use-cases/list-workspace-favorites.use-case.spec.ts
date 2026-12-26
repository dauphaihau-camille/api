import type { AuthenticatedUser } from '~/domains/auth/app/auth.types';
import { UserStatus } from '~/domains/auth/domain/enums/user-status.enum';
import type { DocumentNavigationQueryRepository } from '~/domains/document/app/ports/document-navigation-query.repository';
import type { DocumentAccessGrantRepository } from '~/domains/document/app/ports/document-access-grant.repository';
import type { DocumentAccessSettingRepository } from '~/domains/document/app/ports/document-access-setting.repository';
import { DocumentAccessResolver } from '~/domains/document/app/policies/document-access.resolver';
import { DocumentAccessGrantPermission } from '~/domains/document/domain/enums/document-access-grant-permission.enum';
import { TeamspaceAccessMode } from '~/domains/teamspace/domain/enums/teamspace-access-mode.enum';
import { TeamspaceMemberRole } from '~/domains/teamspace/domain/enums/teamspace-member-role.enum';
import type { WorkspaceRepository } from '~/domains/workspace/app/ports/workspace.repository';
import { WorkspaceRole } from '~/domains/workspace/domain/enums/workspace-role.enum';
import type { FavoriteRepository } from '../ports/favorite.repository';
import { ListWorkspaceFavoritesUseCase } from './list-workspace-favorites.use-case';

describe('ListWorkspaceFavoritesUseCase', () => {
  const currentUser: AuthenticatedUser = {
    userId: 'user-1',
    email: 'user@example.com',
    status: UserStatus.ACTIVE,
    sessionId: 'session-1',
    roles: [],
    permissions: [],
  };

  function createWorkspaceRepository() {
    return {
      findAllForUser: jest.fn().mockResolvedValue([
        {
          id: 'workspace-1',
          version: 1,
          slug: 'workspace-1',
          name: 'Workspace 1',
          description: undefined,
          currentUserRole: WorkspaceRole.OWNER,
          createdAt: new Date('2026-01-01T00:00:00.000Z'),
          updatedAt: new Date('2026-01-01T00:00:00.000Z'),
        },
      ]),
    } as unknown as jest.Mocked<WorkspaceRepository>;
  }

  function createFavoriteRepository() {
    return {
      findFavoritesForWorkspace: jest.fn(),
      findTeamspaceMemberRolesForUser: jest.fn().mockResolvedValue(new Map()),
    } as unknown as jest.Mocked<FavoriteRepository>;
  }

  function createNavigationRepository() {
    return {
      countActiveChildren: jest.fn(),
    } as unknown as jest.Mocked<DocumentNavigationQueryRepository>;
  }

  function createAccessGrantRepository() {
    return {
      findActiveGrantPermissionsByDocumentId: jest.fn().mockResolvedValue(new Map()),
    } as unknown as jest.Mocked<DocumentAccessGrantRepository>;
  }

  function createAccessSettingRepository() {
    return {
      findWorkspaceMemberPermissionsByDocumentId: jest.fn().mockResolvedValue(new Map()),
    } as unknown as jest.Mocked<DocumentAccessSettingRepository>;
  }

  it('returns navigation metadata for favorite documents', async () => {
    const workspaceRepository = createWorkspaceRepository();
    const favoriteRepository = createFavoriteRepository();
    const navigationRepository = createNavigationRepository();

    favoriteRepository.findFavoritesForWorkspace.mockResolvedValue([
      {
        id: 'favorite-1',
        createdAt: new Date('2026-01-02T00:00:00.000Z'),
        workspaceId: 'workspace-1',
        document: {
          id: 'document-1',
          publicId: 'public-1',
          workspaceId: 'workspace-1',
          teamspaceId: undefined,
          teamspaceAccessMode: undefined,
          parentDocumentId: undefined,
          title: 'Parent favorite',
          sortKey: 7,
          ownerUserId: 'user-1',
          hasContent: true,
        },
      },
    ]);
    navigationRepository.countActiveChildren.mockResolvedValue(2);

    const useCase = new ListWorkspaceFavoritesUseCase(
      favoriteRepository,
      workspaceRepository,
      navigationRepository,
      new DocumentAccessResolver(),
      createAccessGrantRepository(),
      createAccessSettingRepository(),
    );

    await expect(
      useCase.execute('workspace-1', currentUser),
    ).resolves.toEqual([
      expect.objectContaining({
        documentId: 'document-1',
        title: 'Parent favorite',
        hasChildren: true,
        hasContent: true,
        access: {
          permission: 'manage',
          canView: true,
          canEdit: true,
          canManage: true,
        },
      }),
    ]);

    expect(navigationRepository.countActiveChildren).toHaveBeenCalledWith(
      'workspace-1',
      'document-1',
    );
  });

  it('returns read-only access for open teamspace favorites visible to workspace members', async () => {
    const workspaceRepository = createWorkspaceRepository();
    workspaceRepository.findAllForUser.mockResolvedValue([
      {
        id: 'workspace-1',
        version: 1,
        slug: 'workspace-1',
        name: 'Workspace 1',
        description: undefined,
        currentUserRole: WorkspaceRole.MEMBER,
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
        updatedAt: new Date('2026-01-01T00:00:00.000Z'),
      },
    ]);
    const favoriteRepository = createFavoriteRepository();
    const navigationRepository = createNavigationRepository();

    favoriteRepository.findFavoritesForWorkspace.mockResolvedValue([
      {
        id: 'favorite-1',
        createdAt: new Date('2026-01-02T00:00:00.000Z'),
        workspaceId: 'workspace-1',
        document: {
          id: 'document-1',
          publicId: 'public-1',
          workspaceId: 'workspace-1',
          teamspaceId: 'teamspace-1',
          teamspaceAccessMode: TeamspaceAccessMode.OPEN,
          parentDocumentId: undefined,
          title: 'Teamspace favorite',
          sortKey: 7,
          ownerUserId: 'another-user',
          hasContent: false,
        },
      },
    ]);
    navigationRepository.countActiveChildren.mockResolvedValue(0);

    const useCase = new ListWorkspaceFavoritesUseCase(
      favoriteRepository,
      workspaceRepository,
      navigationRepository,
      new DocumentAccessResolver(),
      createAccessGrantRepository(),
      createAccessSettingRepository(),
    );

    await expect(
      useCase.execute('workspace-1', currentUser),
    ).resolves.toEqual([
      expect.objectContaining({
        documentId: 'document-1',
        access: {
          permission: 'view',
          canView: true,
          canEdit: false,
          canManage: false,
        },
      }),
    ]);
  });

  it('returns edit access for restricted teamspace editor favorites', async () => {
    const workspaceRepository = createWorkspaceRepository();
    workspaceRepository.findAllForUser.mockResolvedValue([
      {
        id: 'workspace-1',
        version: 1,
        slug: 'workspace-1',
        name: 'Workspace 1',
        description: undefined,
        currentUserRole: WorkspaceRole.MEMBER,
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
        updatedAt: new Date('2026-01-01T00:00:00.000Z'),
      },
    ]);
    const favoriteRepository = createFavoriteRepository();
    const navigationRepository = createNavigationRepository();

    favoriteRepository.findTeamspaceMemberRolesForUser.mockResolvedValue(new Map([
      ['teamspace-1', TeamspaceMemberRole.EDITOR],
    ]));
    favoriteRepository.findFavoritesForWorkspace.mockResolvedValue([
      {
        id: 'favorite-1',
        createdAt: new Date('2026-01-02T00:00:00.000Z'),
        workspaceId: 'workspace-1',
        document: {
          id: 'document-1',
          publicId: 'public-1',
          workspaceId: 'workspace-1',
          teamspaceId: 'teamspace-1',
          teamspaceAccessMode: TeamspaceAccessMode.RESTRICTED,
          parentDocumentId: undefined,
          title: 'Teamspace favorite',
          sortKey: 7,
          ownerUserId: 'another-user',
          hasContent: false,
        },
      },
    ]);
    navigationRepository.countActiveChildren.mockResolvedValue(0);

    const useCase = new ListWorkspaceFavoritesUseCase(
      favoriteRepository,
      workspaceRepository,
      navigationRepository,
      new DocumentAccessResolver(),
      createAccessGrantRepository(),
      createAccessSettingRepository(),
    );

    await expect(
      useCase.execute('workspace-1', currentUser),
    ).resolves.toEqual([
      expect.objectContaining({
        documentId: 'document-1',
        access: {
          permission: 'edit',
          canView: true,
          canEdit: true,
          canManage: false,
        },
      }),
    ]);

    expect(favoriteRepository.findTeamspaceMemberRolesForUser).toHaveBeenCalledWith({
      teamspaceIds: ['teamspace-1'],
      userId: 'user-1',
    });
  });

  it('returns shared private favorites when a direct grant exists', async () => {
    const workspaceRepository = createWorkspaceRepository();
    workspaceRepository.findAllForUser.mockResolvedValue([
      {
        id: 'workspace-1',
        version: 1,
        slug: 'workspace-1',
        name: 'Workspace 1',
        description: undefined,
        currentUserRole: WorkspaceRole.MEMBER,
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
        updatedAt: new Date('2026-01-01T00:00:00.000Z'),
      },
    ]);
    const favoriteRepository = createFavoriteRepository();
    const navigationRepository = createNavigationRepository();
    const accessGrantRepository = createAccessGrantRepository();

    favoriteRepository.findFavoritesForWorkspace.mockResolvedValue([
      {
        id: 'favorite-1',
        createdAt: new Date('2026-01-02T00:00:00.000Z'),
        workspaceId: 'workspace-1',
        document: {
          id: 'document-1',
          publicId: 'public-1',
          workspaceId: 'workspace-1',
          teamspaceId: undefined,
          teamspaceAccessMode: undefined,
          parentDocumentId: undefined,
          title: 'Shared favorite',
          sortKey: 7,
          ownerUserId: 'another-user',
          hasContent: false,
        },
      },
    ]);
    accessGrantRepository.findActiveGrantPermissionsByDocumentId.mockResolvedValue(
      new Map([['document-1', DocumentAccessGrantPermission.EDIT]]),
    );
    navigationRepository.countActiveChildren.mockResolvedValue(0);

    const useCase = new ListWorkspaceFavoritesUseCase(
      favoriteRepository,
      workspaceRepository,
      navigationRepository,
      new DocumentAccessResolver(),
      accessGrantRepository,
      createAccessSettingRepository(),
    );

    await expect(
      useCase.execute('workspace-1', currentUser),
    ).resolves.toEqual([
      expect.objectContaining({
        documentId: 'document-1',
        access: {
          permission: 'edit',
          canView: true,
          canEdit: true,
          canManage: false,
        },
      }),
    ]);
  });
});
