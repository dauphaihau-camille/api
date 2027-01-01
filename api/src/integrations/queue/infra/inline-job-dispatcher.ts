import { Logger } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import type {
  AppJobName,
  AppJobPayloadMap,
  DispatchJobOptions,
} from '~/platform/jobs/app-job.types';
import { JobRunner } from '~/platform/jobs/job-runner';
import type { JobDispatcher } from '../app/ports/job-dispatcher';

export class InlineJobDispatcher implements JobDispatcher {
  private readonly logger = new Logger(InlineJobDispatcher.name);

  constructor(private readonly moduleRef: ModuleRef) {}

  async dispatch<TName extends AppJobName>(
    name: TName,
    payload: AppJobPayloadMap[TName],
    options?: DispatchJobOptions,
  ): Promise<void> {
    if ((options?.delayMs ?? 0) > 0) {
      this.logger.warn(
        `Skipping inline delayed job ${name}; delayed execution requires the redis queue driver`,
      );
      return;
    }

    this.logger.log(
      `Running inline job ${name}${options?.deduplicationKey ? ` (${options.deduplicationKey})` : ''}`,
    );

    const runner = this.moduleRef.get(JobRunner, { strict: false });

    await runner.run(name, payload);
  }
}
