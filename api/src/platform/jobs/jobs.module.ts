import { MikroOrmModule } from '@mikro-orm/nestjs';
import { Module } from '@nestjs/common';
import { PermanentlyDeleteArchivedDocumentJob } from '~/domains/document/jobs/permanently-delete-archived-document.job';
import { DocumentEntity } from '~/domains/document/infra/persistence/entities/document.entity';
import { SendWelcomeEmailJob } from '~/domains/user/jobs/send-welcome-email.job';
import { MailModule } from '~/integrations/mail/mail.module';
import { SendNotificationEmailJob } from '~/integrations/notification/jobs/send-notification-email.job';
import { AppJobRunner } from './app-job-runner';
import { JobRunner } from './job-runner';

@Module({
  imports: [
    MikroOrmModule.forFeature([DocumentEntity]),
    MailModule,
  ],
  providers: [
    PermanentlyDeleteArchivedDocumentJob,
    SendWelcomeEmailJob,
    SendNotificationEmailJob,
    AppJobRunner,
    {
      provide: JobRunner,
      useExisting: AppJobRunner,
    },
  ],
  exports: [AppJobRunner, JobRunner],
})
export class JobsModule {}
