import { ApiProperty } from '@nestjs/swagger';
import {
  IsEmail, IsIn, IsOptional, IsString, MaxLength, 
} from 'class-validator';
import type { EmailAuthIntent } from '../../../app/auth.types';

export class StartEmailAuthDto {
  @ApiProperty({
    example: 'user@example.com',
  })
  @IsEmail()
  email!: string;

  @ApiProperty({
    required: false,
    enum: ['login', 'signup'],
  })
  @IsOptional()
  @IsIn(['login', 'signup'])
  intent?: EmailAuthIntent;

  @ApiProperty({
    required: false,
    example: 'Jane',
  })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  display_name?: string;
}

export class StartEmailAuthPasswordResponseDto {
  @ApiProperty({
    enum: ['password'],
    example: 'password',
  })
  method!: 'password';
}

export class StartEmailAuthEmailCodeResponseDto {
  @ApiProperty({
    enum: ['email_code'],
    example: 'email_code',
  })
  method!: 'email_code';

  @ApiProperty()
  challenge_id!: string;

  @ApiProperty()
  expires_in_seconds!: number;
}

export type StartEmailAuthResponseDto =
  | StartEmailAuthPasswordResponseDto
  | StartEmailAuthEmailCodeResponseDto;

export function toStartEmailAuthResponse(
  result:
    | { method: 'password' }
    | { method: 'email_code'; challengeId: string; expiresInSeconds: number },
): StartEmailAuthResponseDto {
  if (result.method === 'password') {
    return {
      method: 'password',
    };
  }

  return {
    method: 'email_code',
    challenge_id: result.challengeId,
    expires_in_seconds: result.expiresInSeconds,
  };
}
