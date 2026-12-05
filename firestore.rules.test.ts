// Security Rules TDD Test Matrix against Dirty Dozen Payloads
export const DIRTY_DOZEN_CASES = [
  { name: 'Unauthenticated read on conciliaciones', path: '/conciliaciones/c1', op: 'get', expected: 'PERMISSION_DENIED' },
  { name: 'Unverified email on create', path: '/conciliaciones/c1', op: 'create', expected: 'PERMISSION_DENIED' },
  { name: 'Identity spoofing createdByUid', path: '/conciliaciones/c1', op: 'create', expected: 'PERMISSION_DENIED' },
  { name: 'Shadow field isVerified on conteo', path: '/conteos/t1', op: 'create', expected: 'PERMISSION_DENIED' },
  { name: 'ID poisoning >128 chars', path: `/conteos/${'a'.repeat(200)}`, op: 'create', expected: 'PERMISSION_DENIED' },
  { name: 'Oversized notas >500 chars', path: '/conteos/t1', op: 'create', expected: 'PERMISSION_DENIED' },
  { name: 'Unbounded chunk items >200', path: '/conciliaciones/c1/chunks/ch1', op: 'create', expected: 'PERMISSION_DENIED' },
  { name: 'Client-forged timestamp', path: '/conteos/t1', op: 'create', expected: 'PERMISSION_DENIED' },
  { name: 'Immutable createdByUid mutation', path: '/conteos/t1', op: 'update', expected: 'PERMISSION_DENIED' },
  { name: 'Orphaned chunk write without parent', path: '/conciliaciones/missing/chunks/ch1', op: 'create', expected: 'PERMISSION_DENIED' },
  { name: 'Terminal state Cerrado mutation by non-admin', path: '/conteos/t1', op: 'update', expected: 'PERMISSION_DENIED' },
  { name: 'Privilege escalation write to /admins', path: '/admins/uid1', op: 'create', expected: 'PERMISSION_DENIED' },
] as const;
