import type { TeamspaceEntity } from './teamspace.entity';

export interface WorkspaceReference {
  id: string;
}

export interface UserReference {
  id: string;
}

export interface DocumentReference {
  id: string;
  teamspace?: TeamspaceEntity;
}
