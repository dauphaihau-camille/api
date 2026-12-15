import { RequestMethod } from '@nestjs/common';

/**
 * The single source of truth for the HTTP API prefix.
 *
 * The runtime bootstrap and the committed OpenAPI document both read this
 * constant, so a prefix change cannot silently drift the contract.
 */
export const API_GLOBAL_PREFIX = 'v1';

/**
 * Operational endpoints served outside the API prefix. Liveness is excluded
 * because the Next proxy calls it server-side on every navigation.
 */
export const API_GLOBAL_PREFIX_OPTIONS = {
  exclude: [
    { path: 'health', method: RequestMethod.GET },
    { path: 'health/live', method: RequestMethod.GET },
    { path: 'health/ready', method: RequestMethod.GET },
    { path: 'metrics', method: RequestMethod.GET },
  ],
};
