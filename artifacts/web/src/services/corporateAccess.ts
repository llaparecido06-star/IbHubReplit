/** Match the server's nominal permissions; finance.manage does not imply finance.read. */
type Access = { is_super_admin: boolean; permissions: string[] };
export const canReadCorporateContracts = (a: Access) => a.is_super_admin
  || a.permissions.includes("admin.crm_companies") && a.permissions.includes("finance.read");
export const canManageCorporateContracts = (a: Access) => a.is_super_admin
  || a.permissions.includes("admin.crm_companies") && a.permissions.includes("finance.manage");
