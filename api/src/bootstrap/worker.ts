import { NestFactory } from '@nestjs/core';
import { Logger, PinoLogger } from 'nestjs-pino';
import { JobsWorkerModule } from '../platform/jobs/jobs-worker.module';
import { validateAppEnv } from '../platform/config/app-env.config';

async function bootstrap() {
  validateAppEnv(process.env);

  const app = await NestFactory.createApplicationContext(JobsWorkerModule, {
    bufferLogs: true,
  });

  app.useLogger(app.get(Logger));

  const bootstrapLogger = await app.resolve(PinoLogger);

  app.enableShutdownHooks();

  bootstrapLogger.info({
    context: 'Bootstrap',
    event: 'bootstrap.worker.ready',
  }, 'Worker application context ready');
}

void bootstrap();
