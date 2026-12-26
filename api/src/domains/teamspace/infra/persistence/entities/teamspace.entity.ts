import {
  Collection, Entity, Enum, ManyToOne, OneToMany, Opt, Property,
} from '@mikro-orm/core';
import { AbstractEntity } from '~/platform/persistence/abstract-entity';
import { TeamspaceAccessMode } from '../../../domain/enums/teamspace-access-mode.enum';
import type { DocumentReference, WorkspaceReference } from './teamspace-entity-references';
import { TeamspaceMemberEntity } from './teamspace-member.entity';

@Entity({ tableName: 'teamspaces' })
export class TeamspaceEntity extends AbstractEntity {
  @Property({ fieldName: 'version', version: true })
  version = 1;

  @ManyToOne('WorkspaceEntity', { fieldName: 'workspace_id' })
  workspace!: WorkspaceReference;

  @Property({ fieldName: 'name' })
  name!: string;

  @Property({ fieldName: 'description', nullable: true })
  description?: string;

  @Enum({ items: () => TeamspaceAccessMode, fieldName: 'access_mode' })
  accessMode: Opt<TeamspaceAccessMode> = TeamspaceAccessMode.OPEN;

  @OneToMany<DocumentReference, TeamspaceEntity>('DocumentEntity', 'teamspace')
  documents = new Collection<DocumentReference>(this);

  @OneToMany(() => TeamspaceMemberEntity, (member) => member.teamspace)
  members = new Collection<TeamspaceMemberEntity>(this);
}
