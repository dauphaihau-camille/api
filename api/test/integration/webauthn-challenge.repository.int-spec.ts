import { MikroORM } from '@mikro-orm/postgresql';
import { randomUUID } from 'node:crypto';
import { buildDatabaseConfig } from '~/platform/config/database.config';
import { UserStatus } from '~/domains/auth/domain/enums/user-status.enum';
import { MikroOrmWebAuthnChallengeRepository } from '~/domains/auth/infra/persistence/mikro-orm-webauthn-challenge.repository';
import { WebAuthnChallengeEntity } from '~/domains/auth/infra/persistence/entities/webauthn-challenge.entity';
import { UserEntity } from '~/domains/user/infra/persistence/entities/user.entity';
import {
  createTestDatabase,
  dropTestDatabase,
  type TestDatabaseContext,
} from '../support/test-postgres';

jest.setTimeout(30_000);

describe('MikroOrmWebAuthnChallengeRepository integration', () => {
  let testDb: TestDatabaseContext | undefined;
  let orm: MikroORM | undefined;
  let repository: MikroOrmWebAuthnChallengeRepository;
  let owner: UserEntity;
  let otherUser: UserEntity;

  beforeAll(async () => {
    testDb = await createTestDatabase();
    const databaseConfig = buildDatabaseConfig(
      {
        ...process.env,
        DB_HOST: testDb.rootConfig.host,
        DB_PORT: String(testDb.rootConfig.port),
        DB_USER: testDb.rootConfig.user,
        DB_PASSWORD: testDb.rootConfig.password,
        DB_NAME: testDb.dbName,
      },
      { debug: false },
    );

    orm = await MikroORM.init({
      ...databaseConfig,
      entities: [UserEntity, WebAuthnChallengeEntity],
    });
    repository = new MikroOrmWebAuthnChallengeRepository(orm.em);

    const entityManager = orm.em.fork();

    owner = entityManager.create(UserEntity, {
      email: `challenge-owner-${randomUUID()}@example.com`,
      status: UserStatus.ACTIVE,
    });
    otherUser = entityManager.create(UserEntity, {
      email: `challenge-other-${randomUUID()}@example.com`,
      status: UserStatus.ACTIVE,
    });
    await entityManager.flush();
  });

  afterAll(async () => {
    await orm?.close(true);
    if (testDb) {
      await dropTestDatabase(testDb);
    }
  });

  it('allows exactly one of two concurrent login consumes', async () => {
    const challenge = await repository.create({
      challenge: `challenge-${randomUUID()}`,
      type: 'authentication',
      expiresAt: new Date(Date.now() + 60_000),
    });

    const results = await Promise.all([
      repository.consumeForLogin(challenge.id),
      repository.consumeForLogin(challenge.id),
    ]);
    const consumed = results.filter(result => result !== null);

    expect(consumed).toHaveLength(1);
    expect(results.filter(result => result === null)).toHaveLength(1);
    expect(consumed[0]).toMatchObject({
      id: challenge.id,
      challenge: challenge.challenge,
      type: 'authentication',
    });
    expect(consumed[0]?.consumedAt).toBeInstanceOf(Date);
  });

  it('returns null when a challenge was already consumed', async () => {
    const challenge = await repository.create({
      challenge: `challenge-${randomUUID()}`,
      type: 'authentication',
      expiresAt: new Date(Date.now() + 60_000),
    });

    await expect(repository.consumeForLogin(challenge.id)).resolves.toMatchObject({
      id: challenge.id,
    });
    await expect(repository.consumeForLogin(challenge.id)).resolves.toBeNull();
  });

  it('returns null for an expired challenge', async () => {
    const challenge = await repository.create({
      challenge: `challenge-${randomUUID()}`,
      type: 'authentication',
      expiresAt: new Date(Date.now() - 60_000),
    });

    await expect(repository.consumeForLogin(challenge.id)).resolves.toBeNull();

    const stored = await orm!.em.fork().findOneOrFail(
      WebAuthnChallengeEntity,
      { id: challenge.id },
    );

    expect(stored.consumedAt).toBeNull();
  });

  it('returns null when consuming a challenge through the wrong type method', async () => {
    const challenge = await repository.create({
      challenge: `challenge-${randomUUID()}`,
      type: 'authentication',
      expiresAt: new Date(Date.now() + 60_000),
    });

    await expect(
      repository.consumeForRegistration(challenge.id, owner.id),
    ).resolves.toBeNull();
    await expect(repository.consumeForLogin(challenge.id)).resolves.toMatchObject({
      id: challenge.id,
    });
  });

  it('returns null when consuming a registration challenge with the wrong userId', async () => {
    const challenge = await repository.create({
      challenge: `challenge-${randomUUID()}`,
      type: 'registration',
      userId: owner.id,
      expiresAt: new Date(Date.now() + 60_000),
    });

    await expect(
      repository.consumeForRegistration(challenge.id, otherUser.id),
    ).resolves.toBeNull();
    await expect(
      repository.consumeForRegistration(challenge.id, owner.id),
    ).resolves.toMatchObject({
      id: challenge.id,
      userId: owner.id,
      type: 'registration',
    });
  });

  it('returns null for a login challenge with a mismatched stored user scope', async () => {
    const challenge = await repository.create({
      challenge: `challenge-${randomUUID()}`,
      type: 'authentication',
      userId: owner.id,
      expiresAt: new Date(Date.now() + 60_000),
    });

    await expect(repository.consumeForLogin(challenge.id)).resolves.toBeNull();
  });
});
