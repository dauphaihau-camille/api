import type { EntityManager } from '@mikro-orm/postgresql';
import type { TeamspaceRepository } from '~/domains/teamspace/app/ports/teamspace.repository';
import { TeamspaceAccessMode } from '../../teamspace/domain/enums/teamspace-access-mode.enum';
import { TeamspaceMemberRole } from '../../teamspace/domain/enums/teamspace-member-role.enum';
import type { WorkspaceRepository } from '~/domains/workspace/app/ports/workspace.repository';
import { WorkspaceRole } from '../../workspace/domain/enums/workspace-role.enum';
import { MikroOrmDocumentCollaborationRepository } from './mikro-orm-document-collaboration.repository';
import { DocumentEntity } from './persistence/entities/document.entity';

describe('MikroOrmDocumentCollaborationRepository', () => {
  function createRepository(
    document: Record<string, unknown> | null,
    membership?: Record<string, unknown> | null,
    teamspaceMembership?: Record<string, unknown> | null,
  ) {
    const scopedEntityManager = {
      findOne: jest.fn().mockResolvedValue(document),
    };
    const entityManager = {
      fork: jest.fn().mockReturnValue(scopedEntityManager),
    };
    const workspaceRepository = {
      findWorkspaceAccess: jest.fn().mockResolvedValue(
        membership ? { membership } : null,
      ),
    };
    const teamspaceRepository = {
      findMemberRole: jest.fn().mockResolvedValue(
        teamspaceMembership ? teamspaceMembership.role : null,
      ),
    };

    return {
      repository: new MikroOrmDocumentCollaborationRepository(
        entityManager as unknown as EntityManager,
        workspaceRepository as unknown as WorkspaceRepository,
        teamspaceRepository as unknown as TeamspaceRepository,
      ),
      scopedEntityManager,
      workspaceRepository,
      teamspaceRepository,
    };
  }

  it('returns no access when the document does not exist', async () => {
    const { repository, scopedEntityManager, workspaceRepository } = createRepository(null);

    await expect(repository.getAccess('missing-document', 'user-1'))
      .resolves.toBeNull();

    expect(scopedEntityManager.findOne).toHaveBeenCalledTimes(1);
    expect(scopedEntityManager.findOne).toHaveBeenCalledWith(
      DocumentEntity,
      'missing-document',
      { populate: ['workspace', 'teamspace', 'ownerUser'] },
    );
    expect(workspaceRepository.findWorkspaceAccess).not.toHaveBeenCalled();
  });

  it('returns no access when the user is not a workspace member', async () => {
    const document = {
      workspace: { id: 'workspace-1' },
    };
    const { repository, scopedEntityManager, workspaceRepository } = createRepository(document, null);

    await expect(repository.getAccess('document-1', 'outside-user'))
      .resolves.toBeNull();

    expect(scopedEntityManager.findOne).toHaveBeenCalledTimes(1);
    expect(workspaceRepository.findWorkspaceAccess).toHaveBeenCalledWith(
      'workspace-1',
      'outside-user',
    );
  });

  it.each([
    WorkspaceRole.OWNER,
    WorkspaceRole.ADMIN,
    WorkspaceRole.MEMBER,
  ])(
    'returns the %s workspace role for capability resolution',
    async (role) => {
      const document = {
        contentJson: [{ type: 'paragraph' }],
        ownerUser: { id: 'another-user' },
        teamspace: undefined,
        title: 'Private document',
        workspace: { id: 'workspace-1' },
      };
      const { repository } = createRepository(document, { role });

      await expect(repository.getAccess('document-1', 'user-1')).resolves.toEqual({
        content: document.contentJson,
        documentOwnerUserId: document.ownerUser.id,
        documentTeamspaceId: undefined,
        teamspaceAccessMode: undefined,
        teamspaceMemberRole: undefined,
        title: document.title,
        workspaceId: document.workspace.id,
        workspaceRole: role,
      });
    },
  );

  it('returns teamspace access mode and member role for teamspace documents', async () => {
    const document = {
      contentJson: [],
      ownerUser: { id: 'another-user' },
      teamspace: {
        id: 'teamspace-1',
        accessMode: TeamspaceAccessMode.RESTRICTED,
      },
      title: 'Restricted teamspace document',
      workspace: { id: 'workspace-1' },
    };
    const { repository, teamspaceRepository } = createRepository(
      document,
      { role: WorkspaceRole.MEMBER },
      { role: TeamspaceMemberRole.EDITOR },
    );

    await expect(repository.getAccess('document-1', 'user-1')).resolves.toEqual({
      content: document.contentJson,
      documentOwnerUserId: document.ownerUser.id,
      documentTeamspaceId: document.teamspace.id,
      teamspaceAccessMode: TeamspaceAccessMode.RESTRICTED,
      teamspaceMemberRole: TeamspaceMemberRole.EDITOR,
      title: document.title,
      workspaceId: document.workspace.id,
      workspaceRole: WorkspaceRole.MEMBER,
    });

    expect(teamspaceRepository.findMemberRole).toHaveBeenCalledWith(
      'teamspace-1',
      'user-1',
    );
  });
});
