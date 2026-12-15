import {
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import {
  HealthCheckResponseDto,
  HealthLiveResponseDto,
} from './health-check.response.dto';
import { HealthService, type HealthCheckResult } from './health.service';

@Controller('health')
@SkipThrottle()
@ApiTags('Health')
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  @Get('live')
  @Header('Cache-Control', 'no-store')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Liveness',
    description:
      'Answers from the process without dependency checks; safe for browser wake.',
  })
  @ApiOkResponse({
    type: HealthLiveResponseDto,
  })
  getLiveness() {
    return {
      status: 'ok' as const,
      timestamp: new Date().toISOString(),
    };
  }

  @Get()
  @Header('Cache-Control', 'no-store')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Health',
  })
  @ApiOkResponse({
    type: HealthCheckResponseDto,
  })
  @ApiServiceUnavailableResponse({
    description: 'One or more health checks failed.',
    type: HealthCheckResponseDto,
  })
  async getHealth() {
    const result = await this.healthService.check();
    const response = this.toProbeResponse(result);

    if (result.status === 'error') {
      throw new ServiceUnavailableException(response);
    }

    return response;
  }

  @Get('ready')
  @Header('Cache-Control', 'no-store')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Readiness',
  })
  @ApiOkResponse({
    type: HealthCheckResponseDto,
  })
  @ApiServiceUnavailableResponse({
    description: 'One or more readiness checks failed.',
    type: HealthCheckResponseDto,
  })
  async getReadiness() {
    const result = await this.healthService.check();
    const response = this.toProbeResponse(result);

    if (result.status === 'error') {
      throw new ServiceUnavailableException(response);
    }

    return response;
  }

  private toProbeResponse(result: HealthCheckResult): HealthCheckResponseDto {
    const components = {
      db: { ...result.components.db },
      storage: { ...result.components.storage },
    };

    if (process.env.NODE_ENV === 'production') {
      delete components.db.details;
      delete components.storage.details;
    }

    return {
      status: result.status,
      timestamp: result.timestamp,
      components,
    };
  }
}
