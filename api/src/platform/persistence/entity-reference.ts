import type { EntityName } from '@mikro-orm/core';
import type { EntityManager } from '@mikro-orm/postgresql';

/**
 * Creates an ORM reference for a relation whose target entity is declared by
 * entity name. Keeps cross-domain adapters free of foreign entity imports while
 * preserving relation references for persistence.
 */
export function getEntityReference<TReference extends object>(
  entityManager: EntityManager,
  entityName: string,
  entityId: string,
): TReference {
  return entityManager.getReference<object>(entityName as EntityName<object>, entityId) as TReference;
}
