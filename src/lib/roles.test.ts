import { describe, expect, it } from 'vitest';
import { DEFAULT_ROLE_PERMISSIONS, parseRolePermissions, roleCan, roleOf } from './roles';

describe('roleOf', () => {
  it('reads admins, staff roles and new accounts', () => {
    expect(roleOf({ isAdmin: true, role: 'responder' }, true)).toBe('admin');
    expect(roleOf({ role: 'supervisor' }, true)).toBe('supervisor');
    expect(roleOf({ role: 'responder' }, true)).toBe('responder');
    expect(roleOf(null, false)).toBe('responder');
  });

  it('counts an account from before roles as a dispatcher, and anything else as a responder', () => {
    expect(roleOf({}, true)).toBe('dispatcher');
    expect(roleOf({ role: '' }, true)).toBe('dispatcher');
    expect(roleOf({ role: 'bridge' }, true)).toBe('responder');
  });
});

describe('parseRolePermissions', () => {
  it('fills what is missing with the defaults: on for staff, off for responders', () => {
    expect(parseRolePermissions(null)).toEqual(DEFAULT_ROLE_PERMISSIONS);
    expect(DEFAULT_ROLE_PERMISSIONS.dispatcher.createEvents).toBe(true);
    expect(DEFAULT_ROLE_PERMISSIONS.responder.viewEvents).toBe(false);
    const p = parseRolePermissions({ value: { dispatcher: { createEvents: false }, responder: { viewRoster: true, viewEvents: 'yes' } } });
    expect(p.dispatcher.createEvents).toBe(false);
    expect(p.dispatcher.viewEvents).toBe(true);
    expect(p.responder.viewRoster).toBe(true);
    expect(p.responder.viewEvents).toBe(false);
  });
});

describe('roleCan', () => {
  it('lets admins do everything and follows the record for everyone else', () => {
    const p = parseRolePermissions({ value: { supervisor: { exportEventLogs: false } } });
    expect(roleCan('admin', p, 'exportEventLogs')).toBe(true);
    expect(roleCan('supervisor', p, 'exportEventLogs')).toBe(false);
    expect(roleCan('dispatcher', p, 'exportEventLogs')).toBe(true);
  });
});
