import { Inject, Injectable } from '@nestjs/common';
import { AUTH_CONFIG, type AuthConfig } from '../../../../platform/config/auth.config';
import {
  WEBAUTHN_CHALLENGE_TTL_MS,
  WEBAUTHN_TIMEOUT_MS,
} from '../passkey.constants';
import { WebAuthnChallengeRepository } from '../ports/webauthn-challenge.repository';
import { WebAuthnService } from '../ports/webauthn.service';

export interface BeginPasskeyLoginResult {
  challengeId: string;
  options: Record<string, unknown>;
}

@Injectable()
export class BeginPasskeyLoginUseCase {
  constructor(
    private readonly webauthnChallengeRepository: WebAuthnChallengeRepository,
    private readonly webAuthnService: WebAuthnService,
    @Inject(AUTH_CONFIG) private readonly authConfig: AuthConfig,
  ) {}

  async execute(): Promise<BeginPasskeyLoginResult> {
    const generatedOptions =
      await this.webAuthnService.generateAuthenticationOptions({
        rpId: this.authConfig.webauthnRpId,
        timeout: WEBAUTHN_TIMEOUT_MS,
        userVerification: 'preferred',
      });
    const challenge = await this.webauthnChallengeRepository.create({
      challenge: generatedOptions.challenge,
      type: 'authentication',
      expiresAt: new Date(Date.now() + WEBAUTHN_CHALLENGE_TTL_MS),
    });

    return {
      challengeId: challenge.id,
      options: generatedOptions.options,
    };
  }
}
