import { Injectable, Logger } from '@nestjs/common';
import { PermanentlyDeleteArchivedDocumentJob } from '~/domains/document/jobs/permanently-delete-archived-document.job';
import { SendWelcomeEmailJob } from '~/domains/user/jobs/send-welcome-email.job';
import { SendNotificationEmailJob } from '~/integrations/notification/jobs/send-notification-email.job';
import type {
  AppJobHandler,
  AppJobName,
  AppJobPayloadMap,
} from './app-job.types';
import { JobRunner } from './job-runner';

@Injectable()
export class AppJobRunner extends JobRunner {
  private readonly logger = new Logger(AppJobRunner.name);
  private readonly handlersByName: Map<AppJobName, AppJobHandler>;

  constructor(
    private readonly sendWelcomeEmailJob: SendWelcomeEmailJob,
    private readonly sendNotificationEmailJob: SendNotificationEmailJob,
    private readonly permanentlyDeleteArchivedDocumentJob: PermanentlyDeleteArchivedDocumentJob,
  ) {
    super();
    this.handlersByName = new Map<AppJobName, AppJobHandler>([
      this.sendWelcomeEmailJob,
      this.sendNotificationEmailJob,
      this.permanentlyDeleteArchivedDocumentJob,
    ].map((handler) => [handler.jobName, handler]));
  }

  async run<TName extends AppJobName>(
    name: TName,
    payload: AppJobPayloadMap[TName],
  ): Promise<void> {
    this.logger.log(`Running job ${name}`);
    const handler = this.handlersByName.get(name);

    if (!handler) {
      throw new Error(`Unsupported job name: ${String(name)}`);
    }

    await handler.run(payload as never);
  }
}
