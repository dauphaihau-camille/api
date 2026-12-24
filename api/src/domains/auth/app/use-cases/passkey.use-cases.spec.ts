import type { AuthConfig } from '../../../../platform/config/auth.config';
import { err, ok } from '~/platform/application/result';
import { UserStatus } from '../../domain/enums/user-status.enum';
import type { Passkey } from '../../domain/models/passkey';
import type { AuthResponse } from '../auth.types';
import {
  InactiveUserError,
  InvalidWebAuthnChallengeError,
  PasskeyAlreadyRegisteredError,
  PasskeyNotFoundError,
  PasskeyVerificationFailedError,
} from '../errors/auth-app.error';
import type { PasskeyRepository } from '../ports/passkey.repository';
import type { WebAuthnChallengeRepository } from '../ports/webauthn-challenge.repository';
import type { WebAuthnService } from '../ports/webauthn.service';
import type { IssueSessionUseCase } from './shared/issue-session.use-case';
import { CompletePasskeyLoginUseCase } from './complete-passkey-login.use-case';
import { CompletePasskeyRegistrationUseCase } from './complete-passkey-registration.use-case';
import { ListPasskeysUseCase } from './list-passkeys.use-case';
import { RemovePasskeyUseCase } from './remove-passkey.use-case';
import { RenamePasskeyUseCase } from './rename-passkey.use-case';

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

const storedPasskey: Passkey = {
  id: 'passkey-1',
  userId: 'user-1',
  credentialId: 'credential-1',
  publicKey: 'public-key',
  counter: 3,
  transports: ['internal'],
  deviceLabel: 'Work laptop',
  createdAt: new Date('2026-01-01T00:00:00.000Z'),
};

const authResponse: AuthResponse = {
  accessToken: 'access-token',
  refreshToken: 'refresh-token',
  user: {
    id: 'user-1',
    email: 'member@example.com',
    displayName: 'Member User',
    status: UserStatus.ACTIVE,
    sessionId: 'session-1',
    roles: ['member'],
    permissions: [],
  },
};

function buildPasskeyRepository(
  overrides: Partial<jest.Mocked<PasskeyRepository>> = {},
): jest.Mocked<PasskeyRepository> {
  return {
    findByCredentialId: jest.fn().mockResolvedValue(null),
    findByUserId: jest.fn().mockResolvedValue([]),
    create: jest.fn().mockResolvedValue(storedPasskey),
    updateUsage: jest.fn().mockResolvedValue(undefined),
    updateDeviceLabelByIdAndUserId: jest.fn().mockResolvedValue(storedPasskey),
    deleteByIdAndUserId: jest.fn().mockResolvedValue(true),
    ...overrides,
  };
}

function buildChallengeRepository(
  overrides: Partial<jest.Mocked<WebAuthnChallengeRepository>> = {},
): jest.Mocked<WebAuthnChallengeRepository> {
  return {
    create: jest.fn(),
    consumeForRegistration: jest.fn().mockResolvedValue({
      id: 'challenge-1',
      challenge: 'expected-challenge',
      type: 'registration',
      userId: 'user-1',
      expiresAt: new Date(Date.now() + 60_000),
    }),
    consumeForLogin: jest.fn().mockResolvedValue({
      id: 'challenge-1',
      challenge: 'expected-challenge',
      type: 'authentication',
      expiresAt: new Date(Date.now() + 60_000),
    }),
    ...overrides,
  };
}

function buildWebAuthnService(
  overrides: Partial<jest.Mocked<WebAuthnService>> = {},
): jest.Mocked<WebAuthnService> {
  return {
    generateRegistrationOptions: jest.fn(),
    verifyRegistrationResponse: jest.fn().mockResolvedValue({
      verified: true,
      credential: {
        id: 'credential-1',
        publicKey: 'public-key',
        counter: 0,
        transports: ['internal'],
      },
    }),
    generateAuthenticationOptions: jest.fn(),
    verifyAuthenticationResponse: jest.fn().mockResolvedValue({
      verified: true,
      newCounter: 5,
    }),
    ...overrides,
  };
}

function buildIssueSessionUseCase(): jest.Mocked<IssueSessionUseCase> {
  return {
    execute: jest.fn().mockResolvedValue(ok(authResponse)),
  } as unknown as jest.Mocked<IssueSessionUseCase>;
}

describe('CompletePasskeyRegistrationUseCase', () => {
  it('verifies the attestation and persists the passkey for the authenticated user', async () => {
    const passkeyRepository = buildPasskeyRepository();
    const challengeRepository = buildChallengeRepository({
      consumeForRegistration: jest.fn().mockResolvedValue({
        id: 'challenge-1',
        challenge: 'expected-challenge',
        type: 'registration',
        userId: 'user-1',
        expiresAt: new Date(Date.now() + 60_000),
      }),
    });
    const webAuthnService = buildWebAuthnService();
    const useCase = new CompletePasskeyRegistrationUseCase(
      passkeyRepository,
      challengeRepository,
      webAuthnService,
      authConfig,
    );

    const result = await useCase.execute({
      userId: 'user-1',
      challengeId: 'challenge-1',
      credential: {
        id: 'credential-1',
      },
      deviceLabel: '  Work laptop  ',
    });

    expect(result.isOk).toBe(true);
    expect(
      challengeRepository.consumeForRegistration,
    ).toHaveBeenCalledWith('challenge-1', 'user-1');
    expect(webAuthnService.verifyRegistrationResponse).toHaveBeenCalledWith({
      response: { id: 'credential-1' },
      expectedChallenge: 'expected-challenge',
      expectedOrigin: 'http://localhost:5102',
      expectedRPID: 'localhost',
    });
    expect(passkeyRepository.create).toHaveBeenCalledWith({
      userId: 'user-1',
      credentialId: 'credential-1',
      publicKey: 'public-key',
      counter: 0,
      transports: ['internal'],
      deviceLabel: 'Work laptop',
    });
  });

  it('rejects a credential that is already registered', async () => {
    const passkeyRepository = buildPasskeyRepository({
      findByCredentialId: jest.fn().mockResolvedValue(storedPasskey),
    });
    const challengeRepository = buildChallengeRepository({
      consumeForRegistration: jest.fn().mockResolvedValue({
        id: 'challenge-1',
        challenge: 'expected-challenge',
        type: 'registration',
        userId: 'user-1',
        expiresAt: new Date(Date.now() + 60_000),
      }),
    });
    const useCase = new CompletePasskeyRegistrationUseCase(
      passkeyRepository,
      challengeRepository,
      buildWebAuthnService(),
      authConfig,
    );

    const result = await useCase.execute({
      userId: 'user-1',
      challengeId: 'challenge-1',
      credential: {},
    });

    expect(result.isOk).toBe(false);
    if (result.isOk) {
      throw new Error('Expected duplicate registration to fail');
    }
    expect(result.error).toBeInstanceOf(PasskeyAlreadyRegisteredError);
    expect(passkeyRepository.create).not.toHaveBeenCalled();
  });

  it('rejects a credential that loses a concurrent registration race', async () => {
    const passkeyRepository = buildPasskeyRepository({
      create: jest.fn().mockResolvedValue(null),
    });
    const challengeRepository = buildChallengeRepository({
      consumeForRegistration: jest.fn().mockResolvedValue({
        id: 'challenge-1',
        challenge: 'expected-challenge',
        type: 'registration',
        userId: 'user-1',
        expiresAt: new Date(Date.now() + 60_000),
      }),
    });
    const useCase = new CompletePasskeyRegistrationUseCase(
      passkeyRepository,
      challengeRepository,
      buildWebAuthnService(),
      authConfig,
    );

    const result = await useCase.execute({
      userId: 'user-1',
      challengeId: 'challenge-1',
      credential: {},
    });

    expect(result.isOk).toBe(false);
    if (result.isOk) {
      throw new Error('Expected concurrent duplicate registration to fail');
    }
    expect(result.error).toBeInstanceOf(PasskeyAlreadyRegisteredError);
  });

  it('rejects a missing or consumed registration challenge before verification', async () => {
    const challengeRepository = buildChallengeRepository({
      consumeForRegistration: jest.fn().mockResolvedValue(null),
    });
    const webAuthnService = buildWebAuthnService();
    const useCase = new CompletePasskeyRegistrationUseCase(
      buildPasskeyRepository(),
      challengeRepository,
      webAuthnService,
      authConfig,
    );

    const result = await useCase.execute({
      userId: 'user-1',
      challengeId: 'challenge-1',
      credential: {},
    });

    expect(result.isOk).toBe(false);
    if (result.isOk) {
      throw new Error('Expected invalid challenge to fail');
    }
    expect(result.error).toBeInstanceOf(InvalidWebAuthnChallengeError);
    expect(webAuthnService.verifyRegistrationResponse).not.toHaveBeenCalled();
  });

  it('rejects a failed attestation verification', async () => {
    const webAuthnService = buildWebAuthnService({
      verifyRegistrationResponse: jest.fn().mockResolvedValue({
        verified: false,
      }),
    });
    const passkeyRepository = buildPasskeyRepository();
    const useCase = new CompletePasskeyRegistrationUseCase(
      passkeyRepository,
      buildChallengeRepository({
        consumeForRegistration: jest.fn().mockResolvedValue({
          id: 'challenge-1',
          challenge: 'expected-challenge',
          type: 'registration',
          userId: 'user-1',
          expiresAt: new Date(Date.now() + 60_000),
        }),
      }),
      webAuthnService,
      authConfig,
    );

    const result = await useCase.execute({
      userId: 'user-1',
      challengeId: 'challenge-1',
      credential: {},
    });

    expect(result.isOk).toBe(false);
    if (result.isOk) {
      throw new Error('Expected verification failure');
    }
    expect(result.error).toBeInstanceOf(PasskeyVerificationFailedError);
    expect(passkeyRepository.create).not.toHaveBeenCalled();
  });
});

describe('CompletePasskeyLoginUseCase', () => {
  it('verifies the assertion, updates usage, and issues a session', async () => {
    const passkeyRepository = buildPasskeyRepository({
      findByCredentialId: jest.fn().mockResolvedValue(storedPasskey),
    });
    const challengeRepository = buildChallengeRepository();
    const webAuthnService = buildWebAuthnService();
    const issueSessionUseCase = buildIssueSessionUseCase();
    const useCase = new CompletePasskeyLoginUseCase(
      passkeyRepository,
      challengeRepository,
      webAuthnService,
      issueSessionUseCase,
      authConfig,
    );

    const result = await useCase.execute({
      challengeId: 'challenge-1',
      credential: {
        id: 'credential-1',
      },
    });

    expect(result.isOk).toBe(true);
    if (!result.isOk) {
      throw new Error('Expected passkey login to succeed');
    }
    expect(result.value).toEqual(authResponse);
    expect(webAuthnService.verifyAuthenticationResponse).toHaveBeenCalledWith({
      response: { id: 'credential-1' },
      expectedChallenge: 'expected-challenge',
      expectedOrigin: 'http://localhost:5102',
      expectedRPID: 'localhost',
      credential: {
        id: 'credential-1',
        publicKey: 'public-key',
        counter: 3,
        transports: ['internal'],
      },
    });
    expect(passkeyRepository.updateUsage).toHaveBeenCalledWith(
      'passkey-1',
      {
        counter: 5,
        lastUsedAt: expect.any(Date),
      },
    );
    expect(challengeRepository.consumeForLogin).toHaveBeenCalledWith(
      'challenge-1',
    );
    expect(issueSessionUseCase.execute).toHaveBeenCalledWith('user-1');
  });

  it('rejects an expired or consumed login challenge before verification', async () => {
    const challengeRepository = buildChallengeRepository({
      consumeForLogin: jest.fn().mockResolvedValue(null),
    });
    const webAuthnService = buildWebAuthnService();
    const issueSessionUseCase = buildIssueSessionUseCase();
    const useCase = new CompletePasskeyLoginUseCase(
      buildPasskeyRepository(),
      challengeRepository,
      webAuthnService,
      issueSessionUseCase,
      authConfig,
    );

    const result = await useCase.execute({
      challengeId: 'challenge-1',
      credential: {
        id: 'credential-1',
      },
    });

    expect(result.isOk).toBe(false);
    if (result.isOk) {
      throw new Error('Expected invalid challenge to fail');
    }
    expect(result.error).toBeInstanceOf(InvalidWebAuthnChallengeError);
    expect(webAuthnService.verifyAuthenticationResponse).not.toHaveBeenCalled();
    expect(issueSessionUseCase.execute).not.toHaveBeenCalled();
  });

  it('rejects an unknown credential', async () => {
    const passkeyRepository = buildPasskeyRepository({
      findByCredentialId: jest.fn().mockResolvedValue(null),
    });
    const webAuthnService = buildWebAuthnService();
    const useCase = new CompletePasskeyLoginUseCase(
      passkeyRepository,
      buildChallengeRepository(),
      webAuthnService,
      buildIssueSessionUseCase(),
      authConfig,
    );

    const result = await useCase.execute({
      challengeId: 'challenge-1',
      credential: {
        id: 'unknown-credential',
      },
    });

    expect(result.isOk).toBe(false);
    if (result.isOk) {
      throw new Error('Expected unknown credential to fail');
    }
    expect(result.error).toBeInstanceOf(PasskeyVerificationFailedError);
    expect(webAuthnService.verifyAuthenticationResponse).not.toHaveBeenCalled();
  });

  it('rejects a signature counter regression', async () => {
    const passkeyRepository = buildPasskeyRepository({
      findByCredentialId: jest.fn().mockResolvedValue(storedPasskey),
    });
    const webAuthnService = buildWebAuthnService({
      verifyAuthenticationResponse: jest.fn().mockResolvedValue({
        verified: true,
        newCounter: 3,
      }),
    });
    const issueSessionUseCase = buildIssueSessionUseCase();
    const useCase = new CompletePasskeyLoginUseCase(
      passkeyRepository,
      buildChallengeRepository(),
      webAuthnService,
      issueSessionUseCase,
      authConfig,
    );

    const result = await useCase.execute({
      challengeId: 'challenge-1',
      credential: {
        id: 'credential-1',
      },
    });

    expect(result.isOk).toBe(false);
    if (result.isOk) {
      throw new Error('Expected counter regression to fail');
    }
    expect(result.error).toBeInstanceOf(PasskeyVerificationFailedError);
    expect(passkeyRepository.updateUsage).not.toHaveBeenCalled();
    expect(issueSessionUseCase.execute).not.toHaveBeenCalled();
  });

  it('maps an inactive user failure from session issuance', async () => {
    const passkeyRepository = buildPasskeyRepository({
      findByCredentialId: jest.fn().mockResolvedValue(storedPasskey),
    });
    const issueSessionUseCase = {
      execute: jest.fn().mockResolvedValue(err(new InactiveUserError())),
    } as unknown as jest.Mocked<IssueSessionUseCase>;
    const useCase = new CompletePasskeyLoginUseCase(
      passkeyRepository,
      buildChallengeRepository(),
      buildWebAuthnService(),
      issueSessionUseCase,
      authConfig,
    );

    const result = await useCase.execute({
      challengeId: 'challenge-1',
      credential: {
        id: 'credential-1',
      },
    });

    expect(result.isOk).toBe(false);
    if (result.isOk) {
      throw new Error('Expected inactive user to fail');
    }
    expect(result.error).toBeInstanceOf(InactiveUserError);
  });
});

describe('ListPasskeysUseCase', () => {
  it('lists passkeys scoped to the authenticated user', async () => {
    const passkeyRepository = buildPasskeyRepository({
      findByUserId: jest.fn().mockResolvedValue([storedPasskey]),
    });
    const useCase = new ListPasskeysUseCase(passkeyRepository);

    const passkeys = await useCase.execute('user-1');

    expect(passkeys).toEqual([storedPasskey]);
    expect(passkeyRepository.findByUserId).toHaveBeenCalledWith('user-1');
  });
});

describe('RenamePasskeyUseCase', () => {
  it('renames a passkey scoped to the authenticated user', async () => {
    const renamedPasskey: Passkey = {
      ...storedPasskey,
      deviceLabel: 'Home desktop',
    };
    const passkeyRepository = buildPasskeyRepository({
      updateDeviceLabelByIdAndUserId: jest
        .fn()
        .mockResolvedValue(renamedPasskey),
    });
    const useCase = new RenamePasskeyUseCase(passkeyRepository);

    const result = await useCase.execute({
      passkeyId: 'passkey-1',
      userId: 'user-1',
      deviceLabel: '  Home desktop  ',
    });

    expect(result.isOk).toBe(true);
    if (!result.isOk) {
      throw new Error('Expected rename to succeed');
    }
    expect(result.value).toEqual(renamedPasskey);
    expect(passkeyRepository.updateDeviceLabelByIdAndUserId).toHaveBeenCalledWith(
      'passkey-1',
      'user-1',
      'Home desktop',
    );
  });

  it('returns not found when the passkey does not belong to the user', async () => {
    const passkeyRepository = buildPasskeyRepository({
      updateDeviceLabelByIdAndUserId: jest.fn().mockResolvedValue(null),
    });
    const useCase = new RenamePasskeyUseCase(passkeyRepository);

    const result = await useCase.execute({
      passkeyId: 'passkey-1',
      userId: 'user-1',
      deviceLabel: 'Home desktop',
    });

    expect(result.isOk).toBe(false);
    if (result.isOk) {
      throw new Error('Expected missing passkey to fail');
    }
    expect(result.error).toBeInstanceOf(PasskeyNotFoundError);
  });
});

describe('RemovePasskeyUseCase', () => {
  it('removes a passkey scoped to the authenticated user', async () => {
    const passkeyRepository = buildPasskeyRepository({
      deleteByIdAndUserId: jest.fn().mockResolvedValue(true),
    });
    const useCase = new RemovePasskeyUseCase(passkeyRepository);

    const result = await useCase.execute({
      passkeyId: 'passkey-1',
      userId: 'user-1',
    });

    expect(result.isOk).toBe(true);
    expect(passkeyRepository.deleteByIdAndUserId).toHaveBeenCalledWith(
      'passkey-1',
      'user-1',
    );
  });

  it('returns not found when the passkey does not belong to the user', async () => {
    const passkeyRepository = buildPasskeyRepository({
      deleteByIdAndUserId: jest.fn().mockResolvedValue(false),
    });
    const useCase = new RemovePasskeyUseCase(passkeyRepository);

    const result = await useCase.execute({
      passkeyId: 'passkey-1',
      userId: 'user-1',
    });

    expect(result.isOk).toBe(false);
    if (result.isOk) {
      throw new Error('Expected missing passkey to fail');
    }
    expect(result.error).toBeInstanceOf(PasskeyNotFoundError);
  });
});
