import { Inject, Injectable } from '@nestjs/common';
import { AUTH_CONFIG, type AuthConfig } from '../../../../platform/config/auth.config';
import { WEBAUTHN_CHALLENGE_TTL_MS } from '../passkey.constants';
import { PasskeyRepository } from '../ports/passkey.repository';
import { WebAuthnChallengeRepository } from '../ports/webauthn-challenge.repository';
import { WebAuthnService } from '../ports/webauthn.service';

export interface BeginPasskeyRegistrationResult {
  challengeId: string;
  options: Record<string, unknown>;
}

@Injectable()
export class BeginPasskeyRegistrationUseCase {
  constructor(
    private readonly passkeyRepository: PasskeyRepository,
    private readonly webauthnChallengeRepository: WebAuthnChallengeRepository,
    private readonly webAuthnService: WebAuthnService,
    @Inject(AUTH_CONFIG) private readonly authConfig: AuthConfig,
  ) {}

  async execute(input: {
    userId: string;
    email: string;
    displayName?: string;
  }): Promise<BeginPasskeyRegistrationResult> {
    const existingPasskeys = await this.passkeyRepository.findByUserId(
      input.userId,
    );
    const generatedOptions =
      await this.webAuthnService.generateRegistrationOptions({
        rpId: this.authConfig.webauthnRpId,
        rpName: this.authConfig.webauthnRpName,
        userId: input.userId,
        userName: input.email,
        userDisplayName: input.displayName,
        excludeCredentials: existingPasskeys.map((passkey) => ({
          id: passkey.credentialId,
          transports: passkey.transports,
        })),
      });
    const challenge = await this.webauthnChallengeRepository.create({
      challenge: generatedOptions.challenge,
      type: 'registration',
      userId: input.userId,
      expiresAt: new Date(Date.now() + WEBAUTHN_CHALLENGE_TTL_MS),
    });

    return {
      challengeId: challenge.id,
      options: generatedOptions.options,
    };
  }
}
