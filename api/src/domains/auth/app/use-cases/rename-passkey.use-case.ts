import { Injectable } from '@nestjs/common';
import { err, ok, Result } from '~/platform/application/result';
import type { Passkey } from '../../domain/models/passkey';
import { PasskeyNotFoundError } from '../errors/auth-app.error';
import { PASSKEY_DEVICE_LABEL_MAX_LENGTH } from '../passkey.constants';
import { PasskeyRepository } from '../ports/passkey.repository';

@Injectable()
export class RenamePasskeyUseCase {
  constructor(private readonly passkeyRepository: PasskeyRepository) {}

  async execute(input: {
    passkeyId: string;
    userId: string;
    deviceLabel: string;
  }): Promise<Result<Passkey, PasskeyNotFoundError>> {
    const deviceLabel = input.deviceLabel
      .trim()
      .slice(0, PASSKEY_DEVICE_LABEL_MAX_LENGTH);

    const passkey = await this.passkeyRepository.updateDeviceLabelByIdAndUserId(
      input.passkeyId,
      input.userId,
      deviceLabel,
    );

    if (!passkey) {
      return err(new PasskeyNotFoundError());
    }

    return ok(passkey);
  }
}
