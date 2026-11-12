const MANAGED_USER_ROLES = new Set(["CUSTOMER", "ORGANIZER", "SCANNER"]);

export function isManagedUserRole(value) {
  return typeof value === "string" && MANAGED_USER_ROLES.has(value);
}
