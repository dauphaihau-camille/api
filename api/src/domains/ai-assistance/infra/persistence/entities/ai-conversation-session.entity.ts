import { Entity, ManyToOne, Property } from '@mikro-orm/core';
import { AbstractEntity } from '~/platform/persistence/abstract-entity';

export interface AiConversationSessionWorkspaceReference {
  id: string;
}

export interface AiConversationSessionUserReference {
  id: string;
}

@Entity({ tableName: 'ai_conversation_sessions' })
export class AiConversationSessionEntity extends AbstractEntity {
  @Property({ fieldName: 'version', version: true })
  version = 1;

  @ManyToOne('WorkspaceEntity', { fieldName: 'workspace_id' })
  workspace!: AiConversationSessionWorkspaceReference;

  @ManyToOne('UserEntity', { fieldName: 'user_id' })
  user!: AiConversationSessionUserReference;

  @Property({ fieldName: 'title', nullable: true })
  title?: string;

  @Property({ fieldName: 'last_activity_at' })
  lastActivityAt = new Date();
}
