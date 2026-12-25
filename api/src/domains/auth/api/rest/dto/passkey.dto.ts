import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import type { Passkey } from '../../../domain/models/passkey';
import { PASSKEY_DEVICE_LABEL_MAX_LENGTH } from '../../../app/passkey.constants';

export class PasskeyLoginOptionsResponseDto {
  @ApiProperty()
  challenge_id!: string;

  @ApiProperty({
    type: 'object',
    additionalProperties: true,
  })
  options!: Record<string, unknown>;

  static fromResult(result: {
    challengeId: string;
    options: Record<string, unknown>;
  }): PasskeyLoginOptionsResponseDto {
    return {
      challenge_id: result.challengeId,
      options: result.options,
    };
  }
}

export class PasskeyLoginVerifyDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  challenge_id!: string;

  @ApiProperty({
    type: 'object',
    additionalProperties: true,
  })
  @IsObject()
  credential!: Record<string, unknown>;
}

export class PasskeyRegistrationOptionsResponseDto {
  @ApiProperty()
  challenge_id!: string;

  @ApiProperty({
    type: 'object',
    additionalProperties: true,
  })
  options!: Record<string, unknown>;

  static fromResult(result: {
    challengeId: string;
    options: Record<string, unknown>;
  }): PasskeyRegistrationOptionsResponseDto {
    return {
      challenge_id: result.challengeId,
      options: result.options,
    };
  }
}

export class PasskeyRegistrationVerifyDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  challenge_id!: string;

  @ApiProperty({
    type: 'object',
    additionalProperties: true,
  })
  @IsObject()
  credential!: Record<string, unknown>;

  @ApiPropertyOptional({
    maxLength: PASSKEY_DEVICE_LABEL_MAX_LENGTH,
  })
  @IsOptional()
  @IsString()
  @MaxLength(PASSKEY_DEVICE_LABEL_MAX_LENGTH)
  device_label?: string;
}

export class PasskeyRenameDto {
  @ApiProperty({
    maxLength: PASSKEY_DEVICE_LABEL_MAX_LENGTH,
  })
  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @IsString()
  @IsNotEmpty()
  @MaxLength(PASSKEY_DEVICE_LABEL_MAX_LENGTH)
  device_label!: string;
}

export class PasskeyDto {
  @ApiProperty()
  id!: string;

  @ApiPropertyOptional()
  device_label?: string;

  @ApiProperty({
    format: 'date-time',
  })
  created_at!: string;

  @ApiPropertyOptional({
    format: 'date-time',
  })
  last_used_at?: string;

  static fromPasskey(passkey: Passkey): PasskeyDto {
    return {
      id: passkey.id,
      device_label: passkey.deviceLabel,
      created_at: passkey.createdAt.toISOString(),
      last_used_at: passkey.lastUsedAt?.toISOString(),
    };
  }
}

export class ListPasskeysResponseDto {
  @ApiProperty({
    type: [PasskeyDto],
  })
  passkeys!: PasskeyDto[];

  static fromPasskeys(passkeys: Passkey[]): ListPasskeysResponseDto {
    return {
      passkeys: passkeys.map((passkey) => PasskeyDto.fromPasskey(passkey)),
    };
  }
}
