import { Injectable } from '@nestjs/common';
import { err, ok, Result } from '~/platform/application/result';
import { PasskeyNotFoundError } from '../errors/auth-app.error';
import { PasskeyRepository } from '../ports/passkey.repository';

@Injectable()
export class RemovePasskeyUseCase {
  constructor(private readonly passkeyRepository: PasskeyRepository) {}

  async execute(input: {
    passkeyId: string;
    userId: string;
  }): Promise<Result<void, PasskeyNotFoundError>> {
    const removed = await this.passkeyRepository.deleteByIdAndUserId(
      input.passkeyId,
      input.userId,
    );

    if (!removed) {
      return err(new PasskeyNotFoundError());
    }

    return ok(undefined);
  }
}
