// The single import point for all backend service access.
// Usage: import { authService, dbService, storageService, arrayUnion, arrayRemove } from '@/lib/services';

export { authService, dbService, storageService, isPocketbaseBackend, auditLog } from './factory';
export { AUDIT_COLLECTION, auditCsv, type AuditAction, type AuditEntry, type AuditInput, type AuditLog } from './audit';

export {
  arrayUnion,
  arrayRemove,
  isArrayUnion,
  isArrayRemove,
  ServiceError,
  SecondFactorRequiredError,
  SecondFactorSetupRequiredError,
  secondFactorReady,
} from './types';

export type {
  ServiceUser,
  DocSnapshot,
  QueryConstraint,
  WhereOperator,
  FieldValue,
  ArrayUnionValue,
  ArrayRemoveValue,
  Unsubscribe,
  TransactionContext,
  SecondFactorMethod,
  SecondFactorStatus,
  SecondFactorSetup,
  SecondFactorSetupResult,
  MemberSignInHelp,
  EmailSettings,
  EmailSettingsInput,
  EmailSetup,
} from './types';

export type { IAuthService } from './IAuthService';
export type { IDbService } from './IDbService';
export type { IStorageService } from './IStorageService';
