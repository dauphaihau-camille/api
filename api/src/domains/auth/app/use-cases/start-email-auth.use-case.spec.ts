import type { NotificationService } from '~/integrations/notification/notification.service';
import { UserStatus } from '../../domain/enums/user-status.enum';
import { Email } from '../../domain/value-objects/email';
import { PasswordHash } from '../../domain/value-objects/password-hash';
import type {
  AuthUserRepository,
  LoginUserAccount,
} from '../ports/auth-user.repository';
import type { EmailLoginChallengeRepository } from '../ports/email-login-challenge.repository';
import type { TokenHasher } from '../ports/token-hasher';
import { StartEmailAuthUseCase } from './start-email-auth.use-case';

type Harness = {
  authUserRepository: jest.Mocked<AuthUserRepository>;
  emailLoginChallengeRepository: jest.Mocked<EmailLoginChallengeRepository>;
  tokenHasher: jest.Mocked<TokenHasher>;
  notificationService: Pick<jest.Mocked<NotificationService>, 'send'>;
  useCase: StartEmailAuthUseCase;
};

function createHarness(account: LoginUserAccount | null): Harness {
  const authUserRepository = {
    findLoginByEmail: jest.fn().mockResolvedValue(account),
  } as unknown as jest.Mocked<AuthUserRepository>;
  const emailLoginChallengeRepository: jest.Mocked<EmailLoginChallengeRepository> = {
    create: jest.fn().mockResolvedValue({
      id: 'challenge-1',
      email: 'member@example.com',
      codeHash: 'hashed-code',
      expiresAt: new Date(Date.now() + 600_000),
    }),
    findById: jest.fn(),
    save: jest.fn(),
    invalidateActiveChallengesForEmail: jest.fn().mockResolvedValue(undefined),
  };
  const tokenHasher: jest.Mocked<TokenHasher> = {
    hash: jest.fn().mockReturnValue('hashed-code'),
  };
  const notificationService: Pick<jest.Mocked<NotificationService>, 'send'> = {
    send: jest.fn().mockResolvedValue(undefined),
  };
  const useCase = new StartEmailAuthUseCase(
    authUserRepository,
    emailLoginChallengeRepository,
    tokenHasher,
    notificationService as unknown as NotificationService,
  );

  return {
    authUserRepository,
    emailLoginChallengeRepository,
    tokenHasher,
    notificationService,
    useCase,
  };
}

const passwordAccount: LoginUserAccount = {
  id: 'user-1',
  status: UserStatus.ACTIVE,
  passwordHash: PasswordHash.fromPersisted('$2b$10$hashed-password'),
};

describe('StartEmailAuthUseCase', () => {
  it('returns password when the login account has a password and skips challenge and email', async () => {
    const {
      useCase,
      authUserRepository,
      emailLoginChallengeRepository,
      notificationService,
    } = createHarness(passwordAccount);

    const result = await useCase.execute({
      email: 'member@example.com',
    });

    expect(result).toEqual({ method: 'password' });
    expect(authUserRepository.findLoginByEmail).toHaveBeenCalledWith(
      expect.any(Email),
    );
    expect(
      emailLoginChallengeRepository.invalidateActiveChallengesForEmail,
    ).not.toHaveBeenCalled();
    expect(emailLoginChallengeRepository.create).not.toHaveBeenCalled();
    expect(notificationService.send).not.toHaveBeenCalled();
  });

  it('creates a challenge, invalidates older challenges, and sends a code email for a passwordless account', async () => {
    const {
      useCase,
      authUserRepository,
      emailLoginChallengeRepository,
      tokenHasher,
      notificationService,
    } = createHarness({
      id: 'user-1',
      status: UserStatus.ACTIVE,
    });

    const result = await useCase.execute({
      email: 'member@example.com',
    });

    expect(result).toEqual({
      method: 'email_code',
      challengeId: 'challenge-1',
      expiresInSeconds: 600,
    });
    expect(authUserRepository.findLoginByEmail).toHaveBeenCalledWith(
      expect.any(Email),
    );
    expect(
      emailLoginChallengeRepository.invalidateActiveChallengesForEmail,
    ).toHaveBeenCalledWith('member@example.com');
    expect(emailLoginChallengeRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        email: 'member@example.com',
        codeHash: 'hashed-code',
        expiresAt: expect.any(Date),
      }),
    );
    expect(notificationService.send).toHaveBeenCalledWith(
      expect.objectContaining({
        channel: 'email',
        to: {
          email: 'member@example.com',
        },
        subject: 'Your Camille sign-in code',
        tags: ['auth-login-code'],
      }),
    );
    expect(tokenHasher.hash).toHaveBeenCalledWith(expect.stringMatching(/^\d{6}$/));
  });

  it('sends a login code when no account exists for the email', async () => {
    const { useCase, emailLoginChallengeRepository, notificationService } =
      createHarness(null);

    const result = await useCase.execute({
      email: 'unknown@example.com',
    });

    expect(result).toEqual({
      method: 'email_code',
      challengeId: 'challenge-1',
      expiresInSeconds: 600,
    });
    expect(emailLoginChallengeRepository.create).toHaveBeenCalled();
    expect(notificationService.send).toHaveBeenCalled();
  });

  it('sends a sign-up code even when the account has a password', async () => {
    const {
      useCase,
      authUserRepository,
      emailLoginChallengeRepository,
      notificationService,
    } = createHarness(passwordAccount);

    const result = await useCase.execute({
      email: 'member@example.com',
      intent: 'signup',
    });

    expect(result).toEqual({
      method: 'email_code',
      challengeId: 'challenge-1',
      expiresInSeconds: 600,
    });
    expect(authUserRepository.findLoginByEmail).not.toHaveBeenCalled();
    expect(emailLoginChallengeRepository.create).toHaveBeenCalled();
    expect(notificationService.send).toHaveBeenCalledWith(
      expect.objectContaining({
        subject: 'Your Camille sign-up code',
      }),
    );
  });
});
