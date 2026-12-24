import { beforeEach, describe, expect, it, vi } from 'vitest';

const { sent } = vi.hoisted(() => ({ sent: [] as { html: string; subject: string }[] }));
vi.mock('nodemailer', () => ({
  default: {
    createTransport: () => ({
      sendMail: async (mail: { html: string; subject: string }) => {
        sent.push(mail);
        return { messageId: 'test' };
      },
    }),
  },
}));

import { POST } from './route';

const post = (body: unknown, ip: string) =>
  POST(new Request('http://localhost/api/contact', { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': ip }, body: JSON.stringify(body) }));
const message = { name: 'Sam', email: 'sam@example.test', message: 'Hello' };

describe('contact form', () => {
  beforeEach(() => {
    sent.length = 0;
  });

  it('escapes what was typed before it goes into the email', async () => {
    const res = await post({ ...message, name: '<b>Sam</b>', message: 'Hi <img src=x>\n"bye"' }, '10.0.0.1');
    expect(res.status).toBe(200);
    expect(sent[0].html).toContain('&lt;b&gt;Sam&lt;/b&gt;');
    expect(sent[0].html).toContain('Hi &lt;img src=x&gt;<br/>&quot;bye&quot;');
  });

  it('takes ordinary addresses and refuses malformed ones', async () => {
    for (const [i, email] of ['a.b+c@mail.example.co.uk', 'sam@example.test'].entries()) {
      expect((await post({ ...message, email }, `10.0.1.${i}`)).status).toBe(200);
    }
    for (const [i, email] of ['sam', 'sam@example', 'sam@example.', 'sam@.test', 'a@b@example.test', 's am@example.test'].entries()) {
      expect((await post({ ...message, email }, `10.0.2.${i}`)).status).toBe(400);
    }
  });

  it('refuses a message that is too long', async () => {
    expect((await post({ ...message, message: 'x'.repeat(5001) }, '10.0.0.2')).status).toBe(400);
    expect(sent).toHaveLength(0);
  });

  it('limits how many one address can send in a minute', async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 6; i++) statuses.push((await post(message, '10.0.0.3')).status);
    expect(statuses).toEqual([200, 200, 200, 200, 200, 429]);
    expect((await post(message, '10.0.0.4')).status).toBe(200);
  });
});
