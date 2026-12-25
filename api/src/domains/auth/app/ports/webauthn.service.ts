export interface WebAuthnGeneratedOptions {
  challenge: string;
  options: Record<string, unknown>;
}

export interface WebAuthnCredentialDescriptor {
  id: string;
  transports?: string[];
}

export interface WebAuthnRegistrationOptionsInput {
  rpId: string;
  rpName: string;
  userId: string;
  userName: string;
  userDisplayName?: string;
  excludeCredentials: WebAuthnCredentialDescriptor[];
}

export interface WebAuthnRegistrationVerificationInput {
  response: Record<string, unknown>;
  expectedChallenge: string;
  expectedOrigin: string;
  expectedRPID: string;
}

export interface WebAuthnRegistrationVerificationResult {
  verified: boolean;
  credential?: {
    id: string;
    publicKey: string;
    counter: number;
    transports?: string[];
  };
}

export interface WebAuthnAuthenticationOptionsInput {
  rpId: string;
  timeout?: number;
  userVerification?: 'required' | 'preferred' | 'discouraged';
}

export interface WebAuthnStoredCredential {
  id: string;
  publicKey: string;
  counter: number;
  transports?: string[];
}

export interface WebAuthnAuthenticationVerificationInput {
  response: Record<string, unknown>;
  expectedChallenge: string;
  expectedOrigin: string;
  expectedRPID: string;
  credential: WebAuthnStoredCredential;
}

export interface WebAuthnAuthenticationVerificationResult {
  verified: boolean;
  newCounter?: number;
}

export abstract class WebAuthnService {
  abstract generateRegistrationOptions(
    input: WebAuthnRegistrationOptionsInput,
  ): Promise<WebAuthnGeneratedOptions>;

  abstract verifyRegistrationResponse(
    input: WebAuthnRegistrationVerificationInput,
  ): Promise<WebAuthnRegistrationVerificationResult>;

  abstract generateAuthenticationOptions(
    input: WebAuthnAuthenticationOptionsInput,
  ): Promise<WebAuthnGeneratedOptions>;

  abstract verifyAuthenticationResponse(
    input: WebAuthnAuthenticationVerificationInput,
  ): Promise<WebAuthnAuthenticationVerificationResult>;
}
