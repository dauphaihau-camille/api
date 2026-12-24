import { MikroORM } from '@mikro-orm/postgresql';
import { randomUUID } from 'node:crypto';
import { ok } from '~/platform/application/result';
import { buildDatabaseConfig } from '~/platform/config/database.config';
import type { AuthConfig } from '~/platform/config/auth.config';
import { UserStatus } from '~/domains/auth/domain/enums/user-status.enum';
import {
  InvalidWebAuthnChallengeError,
  PasskeyAlreadyRegisteredError,
} from '~/domains/auth/app/errors/auth-app.error';
import type { WebAuthnService } from '~/domains/auth/app/ports/webauthn.service';
import type { IssueSessionUseCase } from '~/domains/auth/app/use-cases/shared/issue-session.use-case';
import { CompletePasskeyLoginUseCase } from '~/domains/auth/app/use-cases/complete-passkey-login.use-case';
import { CompletePasskeyRegistrationUseCase } from '~/domains/auth/app/use-cases/complete-passkey-registration.use-case';
import { MikroOrmPasskeyRepository } from '~/domains/auth/infra/persistence/mikro-orm-passkey.repository';
import { MikroOrmWebAuthnChallengeRepository } from '~/domains/auth/infra/persistence/mikro-orm-webauthn-challenge.repository';
import { UserPasskeyEntity } from '~/domains/auth/infra/persistence/entities/user-passkey.entity';
import { WebAuthnChallengeEntity } from '~/domains/auth/infra/persistence/entities/webauthn-challenge.entity';
import { UserEntity } from '~/domains/user/infra/persistence/entities/user.entity';
import {
  createTestDatabase,
  dropTestDatabase,
  type TestDatabaseContext,
} from '../support/test-postgres';

jest.setTimeout(30_000);

const authConfig: AuthConfig = {
  jwtAccessSecret: 'access-secret',
  jwtAccessTtlSeconds: 900,
  jwtRefreshSecret: 'refresh-secret',
  jwtRefreshTtlSeconds: 604_800,
  appBaseUrl: 'http://localhost:5102',
  accessCookieName: 'accessToken',
  refreshCookieName: 'refreshToken',
  cookiePath: '/',
  cookieSameSite: 'lax',
  cookieSecure: false,
  bcryptSaltRounds: 4,
  webauthnRpId: 'localhost',
  webauthnRpName: 'Camille',
  webauthnOrigin: 'http://localhost:5102',
};

describe('Passkey authentication race integration', () => {
  let testDb: TestDatabaseContext | undefined;
  let orm: MikroORM | undefined;
  let passkeyRepository: MikroOrmPasskeyRepository;
  let challengeRepository: MikroOrmWebAuthnChallengeRepository;
  let owner: UserEntity;
  let issueSessionExecute: jest.Mock;
  let verifyAuthenticationResponse: jest.Mock;
  let verifyRegistrationResponse: jest.Mock;
  let loginUseCase: CompletePasskeyLoginUseCase;
  let registrationUseCase: CompletePasskeyRegistrationUseCase;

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
      entities: [
        UserEntity,
        UserPasskeyEntity,
        WebAuthnChallengeEntity,
      ],
    });

    passkeyRepository = new MikroOrmPasskeyRepository(orm.em);
    challengeRepository = new MikroOrmWebAuthnChallengeRepository(orm.em);

    const entityManager = orm.em.fork();
    owner = entityManager.create(UserEntity, {
      email: `race-owner-${randomUUID()}@example.com`,
      displayName: 'Race Owner',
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

  beforeEach(() => {
    issueSessionExecute = jest.fn(async (userId: string) =>
      ok({
        accessToken: 'access-token',
        refreshToken: 'refresh-token',
        user: {
          id: userId,
          email: owner.email,
          displayName: owner.displayName,
          status: UserStatus.ACTIVE,
          sessionId: 'session-1',
          roles: ['member'],
          permissions: [],
        },
      }));

    verifyAuthenticationResponse = jest.fn().mockResolvedValue({
      verified: true,
      newCounter: 1,
    });

    verifyRegistrationResponse = jest.fn().mockImplementation(
      async ({ response }: { response: Record<string, unknown> }) => ({
        verified: true,
        credential: {
          id: String(response.credentialId),
          publicKey: 'public-key',
          counter: 0,
          transports: ['internal'],
        },
      }),
    );

    const webAuthnService = {
      generateRegistrationOptions: jest.fn(),
      verifyRegistrationResponse,
      generateAuthenticationOptions: jest.fn(),
      verifyAuthenticationResponse,
    } as unknown as WebAuthnService;
    const issueSessionUseCase = {
      execute: issueSessionExecute,
    } as unknown as IssueSessionUseCase;

    loginUseCase = new CompletePasskeyLoginUseCase(
      passkeyRepository,
      challengeRepository,
      webAuthnService,
      issueSessionUseCase,
      authConfig,
    );
    registrationUseCase = new CompletePasskeyRegistrationUseCase(
      passkeyRepository,
      challengeRepository,
      webAuthnService,
      authConfig,
    );
  });

  async function createChallenge(input: {
    type: 'registration' | 'authentication';
    userId?: string;
  }) {
    return challengeRepository.create({
      challenge: `challenge-${randomUUID()}`,
      type: input.type,
      userId: input.userId,
      expiresAt: new Date(Date.now() + 60_000),
    });
  }

  it('issues exactly one session when concurrent logins use the same challenge', async () => {
    const credentialId = `credential-${randomUUID()}`;
    await passkeyRepository.create({
      userId: owner.id,
      credentialId,
      publicKey: 'public-key',
      counter: 0,
      transports: ['internal'],
    });
    const challenge = await createChallenge({
      type: 'authentication',
    });

    const results = await Promise.all([
      loginUseCase.execute({
        challengeId: challenge.id,
        credential: { id: credentialId },
      }),
      loginUseCase.execute({
        challengeId: challenge.id,
        credential: { id: credentialId },
      }),
    ]);

    const successes = results.filter(result => result.isOk);
    const failures = results.filter(result => !result.isOk);

    expect(successes).toHaveLength(1);
    expect(failures).toHaveLength(1);
    if (failures[0]?.isOk) {
      throw new Error('Expected one concurrent login to fail');
    }
    expect(failures[0]?.error).toBeInstanceOf(
      InvalidWebAuthnChallengeError,
    );
    expect(issueSessionExecute).toHaveBeenCalledTimes(1);
    expect(issueSessionExecute).toHaveBeenCalledWith(owner.id);
    expect(verifyAuthenticationResponse).toHaveBeenCalledTimes(1);
  });

  it('registers exactly one passkey when concurrent registrations use the same challenge', async () => {
    const challenge = await createChallenge({
      type: 'registration',
      userId: owner.id,
    });
    const credentialId = `credential-${randomUUID()}`;

    const results = await Promise.all([
      registrationUseCase.execute({
        userId: owner.id,
        challengeId: challenge.id,
        credential: { credentialId },
      }),
      registrationUseCase.execute({
        userId: owner.id,
        challengeId: challenge.id,
        credential: { credentialId },
      }),
    ]);

    expect(results.filter(result => result.isOk)).toHaveLength(1);
    const failure = results.find(result => !result.isOk);
    if (!failure || failure.isOk) {
      throw new Error('Expected one concurrent registration to fail');
    }
    expect(failure.error).toBeInstanceOf(InvalidWebAuthnChallengeError);
    expect(verifyRegistrationResponse).toHaveBeenCalledTimes(1);

    const passkeys = await passkeyRepository.findByUserId(owner.id);
    expect(
      passkeys.filter(passkey => passkey.credentialId === credentialId),
    ).toHaveLength(1);
  });

  it('allows one winner when concurrent registrations use the same credential with different challenges', async () => {
    const firstChallenge = await createChallenge({
      type: 'registration',
      userId: owner.id,
    });
    const secondChallenge = await createChallenge({
      type: 'registration',
      userId: owner.id,
    });
    const credentialId = `credential-${randomUUID()}`;

    const results = await Promise.all([
      registrationUseCase.execute({
        userId: owner.id,
        challengeId: firstChallenge.id,
        credential: { credentialId },
      }),
      registrationUseCase.execute({
        userId: owner.id,
        challengeId: secondChallenge.id,
        credential: { credentialId },
      }),
    ]);

    expect(results.filter(result => result.isOk)).toHaveLength(1);
    const failure = results.find(result => !result.isOk);
    if (!failure || failure.isOk) {
      throw new Error('Expected one duplicate registration to fail');
    }
    expect(failure.error).toBeInstanceOf(PasskeyAlreadyRegisteredError);
    expect(verifyRegistrationResponse).toHaveBeenCalledTimes(2);

    const passkeys = await passkeyRepository.findByUserId(owner.id);
    expect(
      passkeys.filter(passkey => passkey.credentialId === credentialId),
    ).toHaveLength(1);
  });
});
