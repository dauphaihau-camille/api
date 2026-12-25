import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  Patch,
  Post,
  Res,
  UseFilters,
  UseGuards,
} from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser } from '~/platform/decorators/current-user.decorator';
import { resolveOrThrow } from '~/platform/application/result';
import { ApiErrorResponses } from '~/platform/http/api-error-responses.decorator';
import {
  internalServerErrorExample,
  tooManyRequestsErrorExample,
  validationErrorExample,
} from '~/platform/http/api-error-examples';
import type { AuthenticatedUser } from '../../app/auth.types';
import { BeginPasskeyLoginUseCase } from '../../app/use-cases/begin-passkey-login.use-case';
import { BeginPasskeyRegistrationUseCase } from '../../app/use-cases/begin-passkey-registration.use-case';
import { CompletePasskeyLoginUseCase } from '../../app/use-cases/complete-passkey-login.use-case';
import { CompletePasskeyRegistrationUseCase } from '../../app/use-cases/complete-passkey-registration.use-case';
import { ListPasskeysUseCase } from '../../app/use-cases/list-passkeys.use-case';
import { RemovePasskeyUseCase } from '../../app/use-cases/remove-passkey.use-case';
import { RenamePasskeyUseCase } from '../../app/use-cases/rename-passkey.use-case';
import { JwtAuthGuard } from '../guard/jwt-auth.guard';
import { PermissionsGuard } from '../guard/permissions.guard';
import { AuthCookieService } from './auth-cookie.utils';
import { mapAuthAppErrorToHttpException } from './auth-error-mapper';
import {
  inactiveUserErrorExample,
  invalidWebAuthnChallengeErrorExample,
  passkeyAlreadyRegisteredErrorExample,
  passkeyNotFoundErrorExample,
  passkeyVerificationFailedErrorExample,
  unauthorizedErrorExample,
} from './auth-error-examples';
import { AuthHttpExceptionFilter } from './auth-http-exception.filter';
import { authRouteRateLimits } from './auth.controller';
import { AuthResponseDto } from './dto/auth-response.dto';
import {
  ListPasskeysResponseDto,
  PasskeyDto,
  PasskeyLoginOptionsResponseDto,
  PasskeyLoginVerifyDto,
  PasskeyRegistrationOptionsResponseDto,
  PasskeyRegistrationVerifyDto,
  PasskeyRenameDto,
} from './dto/passkey.dto';

@Controller('auth')
@UseFilters(AuthHttpExceptionFilter)
@ApiErrorResponses({
  429: [tooManyRequestsErrorExample],
})
@ApiTags('Auth')
export class PasskeyController {
  constructor(
    private readonly beginPasskeyLoginUseCase: BeginPasskeyLoginUseCase,
    private readonly completePasskeyLoginUseCase: CompletePasskeyLoginUseCase,
    private readonly beginPasskeyRegistrationUseCase: BeginPasskeyRegistrationUseCase,
    private readonly completePasskeyRegistrationUseCase: CompletePasskeyRegistrationUseCase,
    private readonly listPasskeysUseCase: ListPasskeysUseCase,
    private readonly removePasskeyUseCase: RemovePasskeyUseCase,
    private readonly renamePasskeyUseCase: RenamePasskeyUseCase,
    private readonly authCookieService: AuthCookieService,
  ) {}

  @Post('passkey/login/options')
  @ApiErrorResponses({
    500: [internalServerErrorExample],
  })
  @Throttle({
    default: authRouteRateLimits.passkeyLoginOptions,
  })
  @Header('Cache-Control', 'no-store')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Begin passkey login',
  })
  @ApiOkResponse({
    type: PasskeyLoginOptionsResponseDto,
  })
  async beginLogin(): Promise<PasskeyLoginOptionsResponseDto> {
    const result = await this.beginPasskeyLoginUseCase.execute();

    return PasskeyLoginOptionsResponseDto.fromResult(result);
  }

  @Post('passkey/login/verify')
  @ApiErrorResponses({
    400: [validationErrorExample],
    401: [
      invalidWebAuthnChallengeErrorExample,
      passkeyVerificationFailedErrorExample,
    ],
    403: [inactiveUserErrorExample],
    500: [internalServerErrorExample],
  })
  @Throttle({
    default: authRouteRateLimits.login,
  })
  @Header('Cache-Control', 'no-store')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Complete passkey login',
  })
  @ApiOkResponse({
    type: AuthResponseDto,
  })
  async completeLogin(
    @Body() body: PasskeyLoginVerifyDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<AuthResponseDto> {
    const authResponse = resolveOrThrow(
      await this.completePasskeyLoginUseCase.execute({
        challengeId: body.challenge_id,
        credential: body.credential,
      }),
      mapAuthAppErrorToHttpException,
    );

    this.authCookieService.setAuthCookies(response, authResponse);

    return AuthResponseDto.fromAuthResponse(authResponse);
  }

  @Post('passkeys/register/options')
  @ApiErrorResponses({
    401: [unauthorizedErrorExample],
    500: [internalServerErrorExample],
  })
  @Throttle({
    default: authRouteRateLimits.passkeyRegistrationOptions,
  })
  @Header('Cache-Control', 'no-store')
  @HttpCode(200)
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @ApiCookieAuth('access_token')
  @ApiOperation({
    summary: 'Begin passkey registration',
  })
  @ApiOkResponse({
    type: PasskeyRegistrationOptionsResponseDto,
  })
  async beginRegistration(
    @CurrentUser() currentUser: AuthenticatedUser,
  ): Promise<PasskeyRegistrationOptionsResponseDto> {
    const result = await this.beginPasskeyRegistrationUseCase.execute({
      userId: currentUser.userId,
      email: currentUser.email,
      displayName: currentUser.displayName,
    });

    return PasskeyRegistrationOptionsResponseDto.fromResult(result);
  }

  @Post('passkeys/register/verify')
  @ApiErrorResponses({
    400: [validationErrorExample],
    401: [
      unauthorizedErrorExample,
      invalidWebAuthnChallengeErrorExample,
      passkeyVerificationFailedErrorExample,
    ],
    409: [passkeyAlreadyRegisteredErrorExample],
    500: [internalServerErrorExample],
  })
  @Throttle({
    default: authRouteRateLimits.emailStart,
  })
  @Header('Cache-Control', 'no-store')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @ApiCookieAuth('access_token')
  @ApiOperation({
    summary: 'Complete passkey registration',
  })
  @ApiCreatedResponse({
    type: PasskeyDto,
  })
  async completeRegistration(
    @CurrentUser() currentUser: AuthenticatedUser,
    @Body() body: PasskeyRegistrationVerifyDto,
  ): Promise<PasskeyDto> {
    const passkey = resolveOrThrow(
      await this.completePasskeyRegistrationUseCase.execute({
        userId: currentUser.userId,
        challengeId: body.challenge_id,
        credential: body.credential,
        deviceLabel: body.device_label,
      }),
      mapAuthAppErrorToHttpException,
    );

    return PasskeyDto.fromPasskey(passkey);
  }

  @Get('passkeys')
  @ApiErrorResponses({
    401: [unauthorizedErrorExample],
    500: [internalServerErrorExample],
  })
  @Header('Cache-Control', 'no-store')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @ApiCookieAuth('access_token')
  @ApiOperation({
    summary: 'List passkeys',
  })
  @ApiOkResponse({
    type: ListPasskeysResponseDto,
  })
  async list(
    @CurrentUser() currentUser: AuthenticatedUser,
  ): Promise<ListPasskeysResponseDto> {
    const passkeys = await this.listPasskeysUseCase.execute(
      currentUser.userId,
    );

    return ListPasskeysResponseDto.fromPasskeys(passkeys);
  }

  @Patch('passkeys/:id')
  @ApiErrorResponses({
    400: [validationErrorExample],
    401: [unauthorizedErrorExample],
    404: [passkeyNotFoundErrorExample],
    500: [internalServerErrorExample],
  })
  @Header('Cache-Control', 'no-store')
  @HttpCode(200)
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @ApiCookieAuth('access_token')
  @ApiOperation({
    summary: 'Rename passkey',
  })
  @ApiParam({
    name: 'id',
    type: String,
  })
  @ApiOkResponse({
    type: PasskeyDto,
  })
  async rename(
    @CurrentUser() currentUser: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: PasskeyRenameDto,
  ): Promise<PasskeyDto> {
    const passkey = resolveOrThrow(
      await this.renamePasskeyUseCase.execute({
        passkeyId: id,
        userId: currentUser.userId,
        deviceLabel: body.device_label,
      }),
      mapAuthAppErrorToHttpException,
    );

    return PasskeyDto.fromPasskey(passkey);
  }

  @Delete('passkeys/:id')
  @ApiErrorResponses({
    401: [unauthorizedErrorExample],
    404: [passkeyNotFoundErrorExample],
    500: [internalServerErrorExample],
  })
  @Header('Cache-Control', 'no-store')
  @HttpCode(204)
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @ApiCookieAuth('access_token')
  @ApiOperation({
    summary: 'Remove passkey',
  })
  @ApiParam({
    name: 'id',
    type: String,
  })
  @ApiNoContentResponse({
    description: 'Passkey removed.',
  })
  async remove(
    @CurrentUser() currentUser: AuthenticatedUser,
    @Param('id') id: string,
  ): Promise<void> {
    resolveOrThrow(
      await this.removePasskeyUseCase.execute({
        passkeyId: id,
        userId: currentUser.userId,
      }),
      mapAuthAppErrorToHttpException,
    );
  }
}
