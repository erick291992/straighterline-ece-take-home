import { randomUUID } from 'node:crypto'

/**
 * Generates a UUID v4 for newly accepted applications.
 *
 * Wrapped in a named function (rather than calling randomUUID inline at the
 * route handler) so tests can spy on or replace ID generation deterministically
 * without monkey-patching the global crypto object.
 */
export function newApplicationId(): string {
  return randomUUID()
}
