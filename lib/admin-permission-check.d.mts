export function hasAdminPermission(
  isSuperAdmin: boolean,
  grant: { revokedAt: Date | null } | null | undefined,
): boolean;
