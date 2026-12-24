import { Inject, Injectable } from '@nestjs/common';
import { err, Result } from '~/platform/application/result';
import { AUTH_CONFIG, type AuthConfig } from '../../../../platform/config/auth.config';
import type { AuthResponse } from '../auth.types';
import {
  InactiveUserError,
  InvalidWebAuthnChallengeError,
  PasskeyVerificationFailedError,
  UserNotFoundError,
} from '../errors/auth-app.error';
import { PasskeyRepository } from '../ports/passkey.repository';
import { WebAuthnChallengeRepository } from '../ports/webauthn-challenge.repository';
import { WebAuthnService } from '../ports/webauthn.service';
import { IssueSessionUseCase } from './shared/issue-session.use-case';

@Injectable()
export class CompletePasskeyLoginUseCase {
  constructor(
    private readonly passkeyRepository: PasskeyRepository,
    private readonly webauthnChallengeRepository: WebAuthnChallengeRepository,
    private readonly webAuthnService: WebAuthnService,
    private readonly issueSessionUseCase: IssueSessionUseCase,
    @Inject(AUTH_CONFIG) private readonly authConfig: AuthConfig,
  ) {}

  async execute(input: {
    challengeId: string;
    credential: Record<string, unknown>;
  }): Promise<
    Result<
      AuthResponse,
      | InactiveUserError
      | InvalidWebAuthnChallengeError
      | PasskeyVerificationFailedError
      | UserNotFoundError
    >
  > {
    const challenge =
      await this.webauthnChallengeRepository.consumeForLogin(input.challengeId);

    if (!challenge) {
      return err(new InvalidWebAuthnChallengeError());
    }

    const credentialId = input.credential.id;

    if (typeof credentialId !== 'string' || credentialId.length === 0) {
      return err(new PasskeyVerificationFailedError());
    }

    const passkey = await this.passkeyRepository.findByCredentialId(
      credentialId,
    );

    if (!passkey) {
      return err(new PasskeyVerificationFailedError());
    }

    const verification =
      await this.webAuthnService.verifyAuthenticationResponse({
        response: input.credential,
        expectedChallenge: challenge.challenge,
        expectedOrigin: this.authConfig.webauthnOrigin,
        expectedRPID: this.authConfig.webauthnRpId,
        credential: {
          id: passkey.credentialId,
          publicKey: passkey.publicKey,
          counter: passkey.counter,
          transports: passkey.transports,
        },
      });

    if (!verification.verified) {
      return err(new PasskeyVerificationFailedError());
    }

    let nextCounter = passkey.counter;

    if (verification.newCounter !== undefined) {
      if (
        passkey.counter > 0
        && verification.newCounter <= passkey.counter
      ) {
        return err(new PasskeyVerificationFailedError());
      }

      nextCounter = verification.newCounter;
    }

    await this.passkeyRepository.updateUsage(passkey.id, {
      counter: nextCounter,
      lastUsedAt: new Date(),
    });

    return this.issueSessionUseCase.execute(passkey.userId);
  }
}
