import { describe, expect, it } from 'vitest';
import { onlyLocal, providerOf } from './mailProviders';

describe('mail providers', () => {
  it('recognizes a saved server', () => {
    expect(providerOf('SMTP.gmail.com')).toBe('gmail');
    expect(providerOf('mail.agency.example')).toBe('other');
  });
  it('knows addresses whose links work only nearby', () => {
    for (const host of ['localhost', '127.0.0.1', '192.168.1.20', '172.20.0.4', 'dispatch-pc', 'cad.local']) expect(onlyLocal(host)).toBe(true);
    for (const host of ['dispatch.example.org', '172.40.0.1', '8.8.8.8']) expect(onlyLocal(host)).toBe(false);
  });
});
