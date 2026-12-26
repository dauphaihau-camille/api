import { NotFoundError } from '@mikro-orm/core';
import { EntityManager } from '@mikro-orm/postgresql';
import { Injectable } from '@nestjs/common';
import { StorageService } from '~/integrations/storage/app/ports/storage.service';
import { resolveUserAvatarUrl } from '~/integrations/storage/app/user-avatar-url.util';
import { getEntityReference } from '~/platform/persistence/entity-reference';
import { UserVersionConflictError } from '~/domains/user/app/errors/user-app.error';
import {
  UserAccountStore,
  type UserAccountRecord,
} from '~/domains/user/app/ports/user-account.repository';
import {
  AuthUserRepository,
  CreateUserAccountInput,
  LoginUserAccount,
  UpdateUserAccountInput,
  UserAccountVersionConflictError,
} from '../../app/ports/auth-user.repository';
import type { RoleDefinition } from '../../domain/models/role-definition';
import type { UserAccount } from '../../domain/models/user-account';
import { Email } from '../../domain/value-objects/email';
import { PasswordHash } from '../../domain/value-objects/password-hash';
import { PermissionKey } from '../../domain/value-objects/permission-key';
import { RoleKey } from '../../domain/value-objects/role-key';
import type { AuthUserReference } from './entities/abstract-auth.entity';
import { UserCredentialEntity } from './entities/user-credential.entity';
import { RoleEntity } from './entities/role.entity';
import { UserRoleEntity } from './entities/user-role.entity';

type AuthUserRelations = {
  credential?: UserCredentialEntity;
  userRoles: UserRoleEntity[];
};

@Injectable()
export class MikroOrmAuthUserRepository implements AuthUserRepository {
  constructor(
    private readonly entityManager: EntityManager,
    private readonly storageService: StorageService,
    private readonly userAccountStore: UserAccountStore,
  ) {}

  async findByEmail(email: Email): Promise<UserAccount | null> {
    const user = await this.userAccountStore.findByEmail(email.toString());

    if (!user) {
      return null;
    }

    const relations = await this.loadAuthRelations(
      this.entityManager.fork(),
      user.id,
    );

    return this.toUserAccount(user, relations);
  }

  async findLoginByEmail(email: Email): Promise<LoginUserAccount | null> {
    const user = await this.userAccountStore.findByEmail(email.toString());

    if (!user) {
      return null;
    }

    const entityManager = this.entityManager.fork();
    const credential = await entityManager
      .getRepository(UserCredentialEntity)
      .findOne({ user: user.id });

    return {
      id: user.id,
      status: user.status,
      passwordHash: credential
        ? PasswordHash.fromPersisted(credential.passwordHash)
        : undefined,
    };
  }

  async findById(id: string): Promise<UserAccount | null> {
    const user = await this.userAccountStore.findById(id);

    if (!user) {
      return null;
    }

    const relations = await this.loadAuthRelations(
      this.entityManager.fork(),
      user.id,
    );

    return this.toUserAccount(user, relations);
  }

  async create(input: CreateUserAccountInput): Promise<UserAccount> {
    const user = await this.userAccountStore.create({
      email: input.email.toString(),
      displayName: input.displayName,
      avatarSourceType: input.avatarSourceType,
      avatarSourceUrl: input.avatarSourceUrl,
      avatarStorageKey: input.avatarStorageKey,
      status: input.status,
      emailVerifiedAt: input.emailVerifiedAt,
    });

    const entityManager = this.entityManager.fork();
    let credential: UserCredentialEntity | undefined;

    if (input.passwordHash && input.passwordUpdatedAt) {
      const userReference = getEntityReference<AuthUserReference>(
        entityManager,
        'UserEntity',
        user.id,
      );
      credential = entityManager.getRepository(UserCredentialEntity).create({
        user: userReference,
        passwordHash: input.passwordHash.toString(),
        passwordUpdatedAt: input.passwordUpdatedAt,
      });

      await entityManager.persist(credential).flush();
    }

    return this.toUserAccount(user, {
      credential,
      userRoles: [],
    });
  }

  async update(id: string, input: UpdateUserAccountInput): Promise<UserAccount | null> {
    let user: UserAccountRecord | null;

    try {
      user = await this.userAccountStore.update(id, input);
    }
    catch (error) {
      if (error instanceof UserVersionConflictError) {
        throw new UserAccountVersionConflictError();
      }

      throw error;
    }

    if (!user) {
      return null;
    }

    const relations = await this.loadAuthRelations(
      this.entityManager.fork(),
      user.id,
    );

    return this.toUserAccount(user, relations);
  }

  async updatePassword(input: {
    userId: string;
    passwordHash: PasswordHash;
    passwordUpdatedAt: Date;
  }): Promise<void> {
    const user = await this.userAccountStore.findById(input.userId);

    if (!user) {
      throw NotFoundError.findOneFailed('UserEntity', { id: input.userId });
    }

    const entityManager = this.entityManager.fork();
    const credentialRepository = entityManager.getRepository(
      UserCredentialEntity,
    );
    const credential = await credentialRepository.findOne({
      user: input.userId,
    }) ?? credentialRepository.create({
      user: getEntityReference<AuthUserReference>(
        entityManager,
        'UserEntity',
        input.userId,
      ),
      passwordHash: input.passwordHash.toString(),
      passwordUpdatedAt: input.passwordUpdatedAt,
    });

    credential.passwordHash = input.passwordHash.toString();
    credential.passwordUpdatedAt = input.passwordUpdatedAt;

    await entityManager.persist(credential).flush();
  }

  async setEmailVerifiedAt(userId: string, emailVerifiedAt: Date): Promise<void> {
    await this.userAccountStore.setEmailVerifiedAt(userId, emailVerifiedAt);
  }

  async assignRole(userId: string, roleKey: RoleKey): Promise<void> {
    const user = await this.userAccountStore.findById(userId);

    if (!user) {
      throw NotFoundError.findOneFailed('UserEntity', { id: userId });
    }

    const entityManager = this.entityManager.fork();
    const roleRepository = entityManager.getRepository(RoleEntity);
    const userRoleRepository = entityManager.getRepository(UserRoleEntity);
    const role = await roleRepository.findOneOrFail({
      key: roleKey.toString(),
    });
    const existingUserRole = await userRoleRepository.findOne({
      user: userId,
      role,
    });

    if (existingUserRole) {
      return;
    }

    const userRole = userRoleRepository.create({
      user: getEntityReference<AuthUserReference>(
        entityManager,
        'UserEntity',
        userId,
      ),
      role,
      assignedAt: new Date(),
    });

    await entityManager.persist(userRole).flush();
  }

  async ensureRole(roleDefinition: RoleDefinition): Promise<void> {
    const entityManager = this.entityManager.fork();
    const roleRepository = entityManager.getRepository(RoleEntity);
    const existingRole = await roleRepository.findOne({
      key: roleDefinition.key.toString(),
    });

    if (existingRole) {
      return;
    }

    const role = roleRepository.create({
      key: roleDefinition.key.toString(),
      name: roleDefinition.name,
      description: roleDefinition.description,
    });
    await entityManager.persist(role).flush();
  }

  private async loadAuthRelations(
    entityManager: EntityManager,
    userId: string,
  ): Promise<AuthUserRelations> {
    const [credential, userRoles] = await Promise.all([
      entityManager.getRepository(UserCredentialEntity).findOne({ user: userId }),
      entityManager.getRepository(UserRoleEntity).find(
        { user: userId },
        { populate: ['role.rolePermissions.permission'] },
      ),
    ]);

    return {
      credential: credential ?? undefined,
      userRoles,
    };
  }

  private toUserAccount(
    user: UserAccountRecord,
    relations: AuthUserRelations,
  ): UserAccount {
    const avatar = resolveUserAvatarUrl(user, this.storageService);
    const roles = relations.userRoles
      .map((userRole) => RoleKey.create(userRole.role.key))
      .sort((left, right) => left.toString().localeCompare(right.toString()));
    const permissions = Array.from(
      new Map(
        relations.userRoles.flatMap((userRole) =>
          userRole.role.rolePermissions.getItems().map((rolePermission) => {
            const key = PermissionKey.create(rolePermission.permission.key);
            return [key.toString(), key] as const;
          }),
        ),
      ).values(),
    ).sort((left, right) => left.toString().localeCompare(right.toString()));

    return {
      id: user.id,
      version: user.version,
      email: Email.create(user.email),
      displayName: user.displayName,
      ...(avatar ? { avatar } : {}),
      avatarSourceType: user.avatarSourceType,
      avatarSourceUrl: user.avatarSourceUrl,
      avatarStorageKey: user.avatarStorageKey,
      status: user.status,
      emailVerifiedAt: user.emailVerifiedAt,
      passwordHash: relations.credential
        ? PasswordHash.fromPersisted(relations.credential.passwordHash)
        : undefined,
      passwordUpdatedAt: relations.credential?.passwordUpdatedAt,
      roles,
      permissions,
    };
  }
}
