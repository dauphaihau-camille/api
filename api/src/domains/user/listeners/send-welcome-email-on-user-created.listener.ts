import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { JobDispatcher } from '~/integrations/queue/app/ports/job-dispatcher';
import { appJobDeduplicationKey } from '~/platform/jobs/app-job-deduplication';
import { appJobName } from '~/platform/jobs/app-job.names';
import { UserCreatedEvent } from '../events/user-created.event';

@Injectable()
export class SendWelcomeEmailOnUserCreatedListener {
  private readonly logger = new Logger(
    SendWelcomeEmailOnUserCreatedListener.name,
  );

  constructor(private readonly jobDispatcher: JobDispatcher) {}

  @OnEvent('user.created', { async: true, suppressErrors: true })
  async handle(event: UserCreatedEvent): Promise<void> {
    try {
      await this.jobDispatcher.dispatch(
        appJobName.sendWelcomeEmail,
        {
          userId: event.userId,
          email: event.email,
          displayName: event.displayName,
        },
        {
          deduplicationKey: appJobDeduplicationKey.sendWelcomeEmail(event.userId),
        },
      );

      this.logger.log(`Queued welcome email for ${event.email}`);
    }
    catch (error) {
      this.logger.warn(
        `Welcome email enqueue failed for ${event.email}, continuing: ${error instanceof Error ? error.message : 'Unknown error'}`,
      );
    }
  }
}
