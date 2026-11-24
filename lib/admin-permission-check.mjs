/**
 * Central decision rule shared by the admin permission gate and integration tests.
 */
export function hasAdminPermission(isSuperAdmin, grant) {
  return Boolean(isSuperAdmin || (grant && grant.revokedAt == null));
}
