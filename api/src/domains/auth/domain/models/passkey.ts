export interface Passkey {
  id: string;
  userId: string;
  credentialId: string;
  publicKey: string;
  counter: number;
  transports?: string[];
  deviceLabel?: string;
  lastUsedAt?: Date;
  createdAt: Date;
}
