import { MikroOrmModule } from '@mikro-orm/nestjs';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { LoggerModule } from 'nestjs-pino';
import { BullMqWorkerService } from '~/integrations/queue/infra/bullmq-worker.service';
import { QueueModule } from '~/integrations/queue/queue.module';
import { validateAppEnv } from '~/platform/config/app-env.config';
import { buildDatabaseConfig } from '~/platform/config/database.config';
import { buildPinoLoggerParams } from '~/platform/logging/pino-logger.config';
import { JobsModule } from './jobs.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateAppEnv,
    }),
    MikroOrmModule.forRoot({
      ...buildDatabaseConfig(process.env),
      autoLoadEntities: true,
      registerRequestContext: false,
    }),
    LoggerModule.forRoot(buildPinoLoggerParams('worker')),
    JobsModule,
    QueueModule,
  ],
  providers: [BullMqWorkerService],
})
export class JobsWorkerModule {}
