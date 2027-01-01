import { appJobName } from './app-job.names';
import type { AppJobName } from './app-job.types';

export function buildJobDeduplicationKey(
  name: AppJobName,
  ...parts: Array<string | number>
): string {
  return [name, ...parts]
    .map((part) => String(part).trim())
    .filter(Boolean)
    .map((part) => part.replace(/[^a-zA-Z0-9_-]/g, '-'))
    .join('--');
}

export const appJobDeduplicationKey = {
  permanentlyDeleteArchivedDocument(documentId: string, archivedAt: string): string {
    return buildJobDeduplicationKey(
      appJobName.permanentlyDeleteArchivedDocument,
      documentId,
      archivedAt,
    );
  },
  sendWelcomeEmail(userId: string): string {
    return buildJobDeduplicationKey(appJobName.sendWelcomeEmail, userId);
  },
} as const;
