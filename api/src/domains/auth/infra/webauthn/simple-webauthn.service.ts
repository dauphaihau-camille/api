import { Injectable } from '@nestjs/common';
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from '@simplewebauthn/server';
import type {
  AuthenticationResponseJSON,
  RegistrationResponseJSON,
} from '@simplewebauthn/server';
import {
  WebAuthnService,
  type WebAuthnAuthenticationOptionsInput,
  type WebAuthnAuthenticationVerificationInput,
  type WebAuthnAuthenticationVerificationResult,
  type WebAuthnGeneratedOptions,
  type WebAuthnRegistrationOptionsInput,
  type WebAuthnRegistrationVerificationInput,
  type WebAuthnRegistrationVerificationResult,
} from '../../app/ports/webauthn.service';
import { WEBAUTHN_TIMEOUT_MS } from '../../app/passkey.constants';

@Injectable()
export class SimpleWebAuthnService extends WebAuthnService {
  async generateRegistrationOptions(
    input: WebAuthnRegistrationOptionsInput,
  ): Promise<WebAuthnGeneratedOptions> {
    const options = await generateRegistrationOptions({
      rpName: input.rpName,
      rpID: input.rpId,
      userName: input.userName,
      userID: new TextEncoder().encode(input.userId),
      userDisplayName: input.userDisplayName ?? input.userName,
      timeout: WEBAUTHN_TIMEOUT_MS,
      excludeCredentials: input.excludeCredentials.map((credential) => ({
        id: credential.id,
        transports: credential.transports,
      })),
      authenticatorSelection: {
        residentKey: 'preferred',
        userVerification: 'preferred',
      },
    });

    return {
      challenge: options.challenge,
      options: options as unknown as Record<string, unknown>,
    };
  }

  async verifyRegistrationResponse(
    input: WebAuthnRegistrationVerificationInput,
  ): Promise<WebAuthnRegistrationVerificationResult> {
    try {
      const verification = await verifyRegistrationResponse({
        response: input.response as unknown as RegistrationResponseJSON,
        expectedChallenge: input.expectedChallenge,
        expectedOrigin: input.expectedOrigin,
        expectedRPID: input.expectedRPID,
      });

      if (!verification.verified) {
        return { verified: false };
      }

      const { credential } = verification.registrationInfo;
      const responseRecord = input.response.response as
        | { transports?: string[] }
        | undefined;
      const transports =
        credential.transports ?? responseRecord?.transports;

      return {
        verified: true,
        credential: {
          id: credential.id,
          publicKey: Buffer.from(credential.publicKey).toString('base64url'),
          counter: credential.counter,
          transports,
        },
      };
    }
    catch {
      return { verified: false };
    }
  }

  async generateAuthenticationOptions(
    input: WebAuthnAuthenticationOptionsInput,
  ): Promise<WebAuthnGeneratedOptions> {
    const options = await generateAuthenticationOptions({
      rpID: input.rpId,
      timeout: input.timeout ?? WEBAUTHN_TIMEOUT_MS,
      userVerification: input.userVerification ?? 'preferred',
    });

    return {
      challenge: options.challenge,
      options: options as unknown as Record<string, unknown>,
    };
  }

  async verifyAuthenticationResponse(
    input: WebAuthnAuthenticationVerificationInput,
  ): Promise<WebAuthnAuthenticationVerificationResult> {
    try {
      const verification = await verifyAuthenticationResponse({
        response: input.response as unknown as AuthenticationResponseJSON,
        expectedChallenge: input.expectedChallenge,
        expectedOrigin: input.expectedOrigin,
        expectedRPID: input.expectedRPID,
        credential: {
          id: input.credential.id,
          publicKey: new Uint8Array(
            Buffer.from(input.credential.publicKey, 'base64url'),
          ),
          counter: input.credential.counter,
          transports: input.credential.transports,
        },
      });

      if (!verification.verified) {
        return { verified: false };
      }

      return {
        verified: true,
        newCounter: verification.authenticationInfo.newCounter,
      };
    }
    catch {
      return { verified: false };
    }
  }
}
