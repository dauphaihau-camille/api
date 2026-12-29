import { randomInt } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { parseDurationToMilliseconds } from '~/shared/libs/duration';
import { NotificationService } from '~/integrations/notification/notification.service';
import type { EmailAuthIntent } from '../auth.types';
import { Email } from '../../domain/value-objects/email';
import { AuthUserRepository } from '../ports/auth-user.repository';
import { EmailLoginChallengeRepository } from '../ports/email-login-challenge.repository';
import { TokenHasher } from '../ports/token-hasher';

const EMAIL_LOGIN_CODE_TTL_MS = parseDurationToMilliseconds('10m', 600_000);
const EMAIL_LOGIN_CODE_LENGTH = 6;

export type StartEmailAuthResult =
  | { method: 'password' }
  | { method: 'email_code'; challengeId: string; expiresInSeconds: number };

@Injectable()
export class StartEmailAuthUseCase {
  constructor(
    private readonly authUserRepository: AuthUserRepository,
    private readonly emailLoginChallengeRepository: EmailLoginChallengeRepository,
    private readonly tokenHasher: TokenHasher,
    private readonly notificationService: NotificationService,
  ) {}

  async execute(input: {
    email: string;
    intent?: EmailAuthIntent;
  }): Promise<StartEmailAuthResult> {
    const intent = input.intent ?? 'login';
    const email = Email.create(input.email);

    if (intent === 'login') {
      const account = await this.authUserRepository.findLoginByEmail(email);

      if (account?.passwordHash) {
        return { method: 'password' };
      }
    }

    const code = generateEmailLoginCode();
    const expiresAt = new Date(Date.now() + EMAIL_LOGIN_CODE_TTL_MS);

    await this.emailLoginChallengeRepository.invalidateActiveChallengesForEmail(
      email.toString(),
    );

    const challenge = await this.emailLoginChallengeRepository.create({
      email: email.toString(),
      codeHash: this.tokenHasher.hash(code),
      expiresAt,
    });

    await this.notificationService.send({
      channel: 'email',
      delivery: 'async',
      to: {
        email: email.toString(),
      },
      subject: intent === 'signup' ? 'Your Camille sign-up code' : 'Your Camille sign-in code',
      text: `Use this code to ${intent === 'signup' ? 'create your Camille account' : 'sign in to Camille'}: ${code}`,
      html: `<p>Use this code to ${intent === 'signup' ? 'create your Camille account' : 'sign in to Camille'}:</p><p><strong>${code}</strong></p>`,
      tags: ['auth-login-code'],
    });

    return {
      method: 'email_code',
      challengeId: challenge.id,
      expiresInSeconds: Math.floor(EMAIL_LOGIN_CODE_TTL_MS / 1000),
    };
  }
}

function generateEmailLoginCode(): string {
  return randomInt(0, 10 ** EMAIL_LOGIN_CODE_LENGTH)
    .toString()
    .padStart(EMAIL_LOGIN_CODE_LENGTH, '0');
}
