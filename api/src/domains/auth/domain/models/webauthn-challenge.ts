export type WebAuthnChallengeType = 'registration' | 'authentication';

export interface WebAuthnChallenge {
  id: string;
  challenge: string;
  type: WebAuthnChallengeType;
  userId?: string;
  expiresAt: Date;
  consumedAt?: Date;
}
