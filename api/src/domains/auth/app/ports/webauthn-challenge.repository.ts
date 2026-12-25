import type {
  WebAuthnChallenge,
  WebAuthnChallengeType,
} from '../../domain/models/webauthn-challenge';

export interface CreateWebAuthnChallengeInput {
  challenge: string;
  type: WebAuthnChallengeType;
  userId?: string;
  expiresAt: Date;
}

export abstract class WebAuthnChallengeRepository {
  abstract create(
    input: CreateWebAuthnChallengeInput,
  ): Promise<WebAuthnChallenge>;

  abstract consumeForRegistration(
    id: string,
    userId: string,
  ): Promise<WebAuthnChallenge | null>;

  abstract consumeForLogin(
    id: string,
  ): Promise<WebAuthnChallenge | null>;
}
