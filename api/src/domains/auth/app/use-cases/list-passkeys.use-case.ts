import { Injectable } from '@nestjs/common';
import type { Passkey } from '../../domain/models/passkey';
import { PasskeyRepository } from '../ports/passkey.repository';

@Injectable()
export class ListPasskeysUseCase {
  constructor(private readonly passkeyRepository: PasskeyRepository) {}

  execute(userId: string): Promise<Passkey[]> {
    return this.passkeyRepository.findByUserId(userId);
  }
}
