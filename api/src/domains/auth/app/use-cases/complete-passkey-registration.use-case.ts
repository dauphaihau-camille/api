import { Inject, Injectable } from '@nestjs/common';
import { err, ok, Result } from '~/platform/application/result';
import { AUTH_CONFIG, type AuthConfig } from '../../../../platform/config/auth.config';
import type { Passkey } from '../../domain/models/passkey';
import {
  InvalidWebAuthnChallengeError,
  PasskeyAlreadyRegisteredError,
  PasskeyVerificationFailedError,
} from '../errors/auth-app.error';
import { PASSKEY_DEVICE_LABEL_MAX_LENGTH } from '../passkey.constants';
import { PasskeyRepository } from '../ports/passkey.repository';
import { WebAuthnChallengeRepository } from '../ports/webauthn-challenge.repository';
import { WebAuthnService } from '../ports/webauthn.service';

@Injectable()
export class CompletePasskeyRegistrationUseCase {
  constructor(
    private readonly passkeyRepository: PasskeyRepository,
    private readonly webauthnChallengeRepository: WebAuthnChallengeRepository,
    private readonly webAuthnService: WebAuthnService,
    @Inject(AUTH_CONFIG) private readonly authConfig: AuthConfig,
  ) {}

  async execute(input: {
    userId: string;
    challengeId: string;
    credential: Record<string, unknown>;
    deviceLabel?: string;
  }): Promise<
    Result<
      Passkey,
      | InvalidWebAuthnChallengeError
      | PasskeyAlreadyRegisteredError
      | PasskeyVerificationFailedError
    >
  > {
    const challenge =
      await this.webauthnChallengeRepository.consumeForRegistration(
        input.challengeId,
        input.userId,
      );

    if (!challenge) {
      return err(new InvalidWebAuthnChallengeError());
    }

    const verification = await this.webAuthnService.verifyRegistrationResponse({
      response: input.credential,
      expectedChallenge: challenge.challenge,
      expectedOrigin: this.authConfig.webauthnOrigin,
      expectedRPID: this.authConfig.webauthnRpId,
    });

    if (!verification.verified || !verification.credential) {
      return err(new PasskeyVerificationFailedError());
    }

    const existingPasskey = await this.passkeyRepository.findByCredentialId(
      verification.credential.id,
    );

    if (existingPasskey) {
      return err(new PasskeyAlreadyRegisteredError());
    }

    const passkey = await this.passkeyRepository.create({
      userId: input.userId,
      credentialId: verification.credential.id,
      publicKey: verification.credential.publicKey,
      counter: verification.credential.counter,
      transports: verification.credential.transports,
      deviceLabel: normalizeDeviceLabel(input.deviceLabel),
    });

    if (!passkey) {
      return err(new PasskeyAlreadyRegisteredError());
    }

    return ok(passkey);
  }
}

// ---------- Private helpers ----------

function normalizeDeviceLabel(deviceLabel: string | undefined): string | undefined {
  const trimmed = deviceLabel?.trim();

  if (!trimmed) {
    return undefined;
  }

  return trimmed.slice(0, PASSKEY_DEVICE_LABEL_MAX_LENGTH);
}
