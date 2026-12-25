import type { Passkey } from '../../domain/models/passkey';

export interface CreatePasskeyInput {
  userId: string;
  credentialId: string;
  publicKey: string;
  counter: number;
  transports?: string[];
  deviceLabel?: string;
}

export abstract class PasskeyRepository {
  abstract findByCredentialId(
    credentialId: string,
  ): Promise<Passkey | null>;

  abstract findByUserId(userId: string): Promise<Passkey[]>;

  abstract create(input: CreatePasskeyInput): Promise<Passkey | null>;

  abstract updateUsage(
    id: string,
    input: { counter: number; lastUsedAt: Date },
  ): Promise<void>;

  abstract updateDeviceLabelByIdAndUserId(
    id: string,
    userId: string,
    deviceLabel: string,
  ): Promise<Passkey | null>;

  abstract deleteByIdAndUserId(id: string, userId: string): Promise<boolean>;
}
