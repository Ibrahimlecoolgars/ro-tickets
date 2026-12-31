import { AdminPermissionCode } from "@prisma/client";

const permissionsConnues = new Set<string>(Object.values(AdminPermissionCode));

export function permissionAdministrateurDelegable(permission: string): boolean {
  return permissionsConnues.has(permission) && permission !== AdminPermissionCode.REFUNDS_MANAGE;
}

export function permissionAdministrateurRevoquable(permission: string): boolean {
  return permissionsConnues.has(permission);
}
