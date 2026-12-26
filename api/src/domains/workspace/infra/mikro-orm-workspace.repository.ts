import { LockMode, OptimisticLockError } from '@mikro-orm/core';
import { EntityManager } from '@mikro-orm/postgresql';
import { Injectable } from '@nestjs/common';
import { getEntityReference } from '~/platform/persistence/entity-reference';
import { UserRepository } from '~/domains/user/app/ports/user.repository';
import {
  WorkspaceMemberVersionConflictError,
  WorkspaceRepository,
  WorkspaceVersionConflictError,
  type WorkspaceUserRecord,
} from '../app/ports/workspace.repository';
import type {
  WorkspaceAccess,
  WorkspaceMemberSummary,
  WorkspaceSummary,
} from '../app/contracts/workspace.contract';
import { WorkspaceRole } from '../domain/enums/workspace-role.enum';
import { WorkspaceEntity } from './persistence/entities/workspace.entity';
import {
  WorkspaceMemberEntity,
  type WorkspaceMemberUserReference,
} from './persistence/entities/workspace-member.entity';

interface MemberUserSummary {
  id: string;
  email: string;
  displayName?: string;
  avatar?: string;
}

@Injectable()
export class MikroOrmWorkspaceRepository implements WorkspaceRepository {
  constructor(
    private readonly entityManager: EntityManager,
    private readonly userRepository: UserRepository,
  ) {}

  async findAllForUser(userId: string): Promise<WorkspaceSummary[]> {
    const memberships = await this.entityManager.fork().find(
      WorkspaceMemberEntity,
      { user: userId },
      {
        populate: ['workspace'],
        orderBy: {
          joinedAt: 'asc',
        },
      },
    );

    return memberships.map((membership) =>
      this.toWorkspaceSummary(membership.workspace, membership.role),
    );
  }

  async findBySlug(slug: string): Promise<WorkspaceSummary | null> {
    const workspace = await this.entityManager.fork().findOne(WorkspaceEntity, { slug });

    return workspace ? this.toWorkspaceSummary(workspace, WorkspaceRole.MEMBER) : null;
  }

  async findById(workspaceId: string): Promise<WorkspaceSummary | null> {
    const workspace = await this.entityManager.fork().findOne(WorkspaceEntity, { id: workspaceId });

    return workspace ? this.toWorkspaceSummary(workspace, WorkspaceRole.MEMBER) : null;
  }

  async exists(workspaceId: string): Promise<boolean> {
    const workspace = await this.entityManager.fork().findOne(
      WorkspaceEntity,
      { id: workspaceId },
      { fields: ['id'] },
    );

    return workspace !== null;
  }

  async findWorkspaceAccess(
    workspaceId: string,
    userId: string,
  ): Promise<WorkspaceAccess | null> {
    const membership = await this.entityManager.fork().findOne(
      WorkspaceMemberEntity,
      {
        workspace: workspaceId,
        user: userId,
      },
      {
        populate: ['workspace'],
      },
    );

    if (!membership) {
      return null;
    }

    const user = await this.findUserSummary(membership.user.id);

    if (!user) {
      return null;
    }

    return {
      workspace: this.toWorkspaceSummary(membership.workspace, membership.role),
      membership: this.toMemberSummary(membership, user),
    };
  }

  async createWorkspace(input: {
    ownerUserId: string;
    name: string;
    slug: string;
    description?: string;
  }): Promise<WorkspaceAccess> {
    const entityManager = this.entityManager.fork();
    const workspaceRepository = entityManager.getRepository(WorkspaceEntity);
    const membershipRepository = entityManager.getRepository(WorkspaceMemberEntity);
    const owner = await this.findUserSummary(input.ownerUserId);

    if (!owner) {
      throw new Error(`User not found: ${input.ownerUserId}`);
    }

    const workspace = workspaceRepository.create({
      name: input.name,
      slug: input.slug,
      description: input.description,
    });

    const membership = membershipRepository.create({
      workspace,
      user: getEntityReference<WorkspaceMemberUserReference>(
        entityManager,
        'UserEntity',
        owner.id,
      ),
      role: WorkspaceRole.OWNER,
      joinedAt: new Date(),
    });

    await entityManager.persist([workspace, membership]).flush();

    return {
      workspace: this.toWorkspaceSummary(workspace, membership.role),
      membership: this.toMemberSummary(membership, owner),
    };
  }

  async updateWorkspace(input: {
    workspaceId: string;
    version: number;
    name?: string;
    slug?: string;
    description?: string;
  }): Promise<WorkspaceSummary | null> {
    const entityManager = this.entityManager.fork();
    const workspaceRepository = entityManager.getRepository(WorkspaceEntity);

    try {
      const workspace = await workspaceRepository.findOne(
        { id: input.workspaceId },
        {
          lockMode: LockMode.OPTIMISTIC,
          lockVersion: input.version,
        },
      );

      if (!workspace) {
        return null;
      }

      if (input.name !== undefined) {
        workspace.name = input.name;
      }

      if (input.slug !== undefined) {
        workspace.slug = input.slug;
      }

      if (input.description !== undefined) {
        workspace.description = input.description;
      }

      await entityManager.persist(workspace).flush();

      return this.toWorkspaceSummary(workspace, WorkspaceRole.MEMBER);
    }
    catch (error) {
      if (error instanceof OptimisticLockError) {
        throw new WorkspaceVersionConflictError();
      }

      throw error;
    }
  }

  async deleteWorkspace(workspaceId: string): Promise<boolean> {
    const entityManager = this.entityManager.fork();
    const workspaceRepository = entityManager.getRepository(WorkspaceEntity);
    const workspace = await workspaceRepository.findOne({ id: workspaceId });

    if (!workspace) {
      return false;
    }

    await entityManager.remove(workspace).flush();

    return true;
  }

  async findMembers(workspaceId: string): Promise<WorkspaceMemberSummary[]> {
    const memberships = await this.entityManager.fork().find(
      WorkspaceMemberEntity,
      { workspace: workspaceId },
      {
        orderBy: {
          role: 'asc',
          joinedAt: 'asc',
        },
      },
    );

    const usersById = await this.findUserSummaries(
      memberships.map((membership) => membership.user.id),
    );

    return memberships.flatMap((membership) => {
      const user = usersById.get(membership.user.id);

      return user ? [this.toMemberSummary(membership, user)] : [];
    });
  }

  async searchMembers(input: {
    workspaceId: string;
    query?: string;
    limit: number;
  }): Promise<WorkspaceMemberSummary[]> {
    const entityManager = this.entityManager.fork();
    const normalizedQuery = input.query?.trim().toLowerCase();

    const memberships = await entityManager.find(
      WorkspaceMemberEntity,
      { workspace: input.workspaceId },
      {
        orderBy: {
          role: 'asc',
          joinedAt: 'asc',
        },
        ...(normalizedQuery ? {} : { limit: input.limit }),
      },
    );

    if (memberships.length === 0) {
      return [];
    }

    const usersById = await this.findUserSummaries(
      memberships.map((membership) => membership.user.id),
    );
    const rows = memberships.flatMap((membership) => {
      const user = usersById.get(membership.user.id);

      return user ? [{ membership, user }] : [];
    });
    const matchingRows = normalizedQuery
      ? rows.filter(({ user }) =>
        user.email.toLowerCase().includes(normalizedQuery)
        || (user.displayName ?? '').toLowerCase().includes(normalizedQuery))
      : rows;

    return matchingRows
      .slice(0, input.limit)
      .map(({ membership, user }) => this.toMemberSummary(membership, user));
  }

  async findMemberById(
    workspaceId: string,
    memberId: string,
  ): Promise<WorkspaceMemberSummary | null> {
    const membership = await this.entityManager.fork().findOne(
      WorkspaceMemberEntity,
      {
        id: memberId,
        workspace: workspaceId,
      },
    );

    if (!membership) {
      return null;
    }

    const user = await this.findUserSummary(membership.user.id);

    return user ? this.toMemberSummary(membership, user) : null;
  }

  async findUserByEmail(email: string): Promise<WorkspaceUserRecord | null> {
    const user = await this.userRepository.findSummaryByEmail(email.toLowerCase());

    return user
      ? {
        id: user.id,
        email: user.email,
        displayName: user.displayName,
        avatar: user.avatar,
      }
      : null;
  }

  async addMember(input: {
    workspaceId: string;
    userId: string;
    role: WorkspaceRole;
  }): Promise<WorkspaceMemberSummary> {
    const entityManager = this.entityManager.fork();
    const membershipRepository = entityManager.getRepository(WorkspaceMemberEntity);
    const workspaceRepository = entityManager.getRepository(WorkspaceEntity);
    const workspace = await workspaceRepository.findOneOrFail({ id: input.workspaceId });
    const user = await this.findUserSummary(input.userId);

    if (!user) {
      throw new Error(`User not found: ${input.userId}`);
    }

    const membership = membershipRepository.create({
      workspace,
      user: getEntityReference<WorkspaceMemberUserReference>(
        entityManager,
        'UserEntity',
        input.userId,
      ),
      role: input.role,
      joinedAt: new Date(),
    });

    await entityManager.persist(membership).flush();

    return this.toMemberSummary(membership, user);
  }

  async updateMemberRole(input: {
    workspaceId: string;
    memberId: string;
    version: number;
    role: WorkspaceRole;
  }): Promise<WorkspaceMemberSummary | null> {
    const entityManager = this.entityManager.fork();
    const membershipRepository = entityManager.getRepository(WorkspaceMemberEntity);

    try {
      const membership = await membershipRepository.findOne(
        {
          id: input.memberId,
          workspace: input.workspaceId,
        },
        {
          lockMode: LockMode.OPTIMISTIC,
          lockVersion: input.version,
        },
      );

      if (!membership) {
        return null;
      }

      const user = await this.findUserSummary(membership.user.id);

      if (!user) {
        return null;
      }

      membership.role = input.role;
      await entityManager.persist(membership).flush();

      return this.toMemberSummary(membership, user);
    }
    catch (error) {
      if (error instanceof OptimisticLockError) {
        throw new WorkspaceMemberVersionConflictError();
      }

      throw error;
    }
  }

  async removeMember(
    workspaceId: string,
    memberId: string,
  ): Promise<WorkspaceMemberSummary | null> {
    const entityManager = this.entityManager.fork();
    const membershipRepository = entityManager.getRepository(WorkspaceMemberEntity);
    const membership = await membershipRepository.findOne(
      {
        id: memberId,
        workspace: workspaceId,
      },
    );

    if (!membership) {
      return null;
    }

    const user = await this.findUserSummary(membership.user.id);

    if (!user) {
      return null;
    }

    const summary = this.toMemberSummary(membership, user);
    await entityManager.remove(membership).flush();

    return summary;
  }

  async countMembers(workspaceId: string): Promise<number> {
    return this.entityManager.fork().count(WorkspaceMemberEntity, {
      workspace: workspaceId,
    });
  }

  async countMembersByRole(
    workspaceId: string,
    role: WorkspaceRole,
  ): Promise<number> {
    return this.entityManager.fork().count(WorkspaceMemberEntity, {
      workspace: workspaceId,
      role,
    });
  }

  private toWorkspaceSummary(
    workspace: WorkspaceEntity,
    currentUserRole: WorkspaceRole,
  ): WorkspaceSummary {
    return {
      id: workspace.id,
      version: workspace.version,
      name: workspace.name,
      slug: workspace.slug,
      description: workspace.description,
      currentUserRole,
      createdAt: workspace.createdAt,
      updatedAt: workspace.updatedAt,
    };
  }

  private toMemberSummary(
    membership: WorkspaceMemberEntity,
    user: MemberUserSummary,
  ): WorkspaceMemberSummary {
    return {
      id: membership.id,
      version: membership.version,
      userId: membership.user.id,
      email: user.email,
      displayName: user.displayName,
      ...(user.avatar ? { avatar: user.avatar } : {}),
      role: membership.role,
      joinedAt: membership.joinedAt,
    };
  }

  private async findUserSummary(userId: string): Promise<MemberUserSummary | null> {
    const users = await this.findUserSummaries([userId]);

    return users.get(userId) ?? null;
  }

  private async findUserSummaries(
    userIds: string[],
  ): Promise<Map<string, MemberUserSummary>> {
    const uniqueIds = Array.from(new Set(userIds));

    if (uniqueIds.length === 0) {
      return new Map();
    }

    const users = await this.userRepository.findSummariesByIds(uniqueIds);

    return new Map(users.map((user): [string, MemberUserSummary] => [user.id, user]));
  }
}
