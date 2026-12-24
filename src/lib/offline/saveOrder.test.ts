import { describe, expect, it } from 'vitest';
import { createSaveOrder, saveWithin } from './saveOrder';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('save order', () => {
  it('starts a change only once the one before it is done', async () => {
    const order = createSaveOrder();
    const log: string[] = [];
    const slow = order.run(async () => {
      log.push('first starts');
      await wait(20);
      log.push('first ends');
    });
    const quick = order.run(async () => void log.push('second'));
    await Promise.all([slow, quick]);
    expect(log).toEqual(['first starts', 'first ends', 'second']);
  });

  it('reports a failed change to its own caller and carries on', async () => {
    const order = createSaveOrder();
    const failed = order.run(async () => {
      throw new Error('refused');
    });
    const next = order.run(async () => 'saved');
    await expect(failed).rejects.toThrow('refused');
    await expect(next).resolves.toBe('saved');
  });

  it('settles after the changes made so far, failed ones too', async () => {
    const order = createSaveOrder();
    let done = false;
    order.run(async () => {
      await wait(10);
      done = true;
      throw new Error('refused');
    }).catch(() => undefined);
    await order.settled();
    expect(done).toBe(true);
  });
});

describe('saveWithin', () => {
  it('keeps a save that ran out of time from writing later', async () => {
    let wrote = false;
    const save = saveWithin(10, async (stillWanted) => {
      await wait(30);
      stillWanted();
      wrote = true;
    });
    await expect(save).rejects.toMatchObject({ name: 'OfflineTimeout' });
    await wait(40);
    expect(wrote).toBe(false);
  });

  it('gives back what an in-time save returns', async () => {
    await expect(saveWithin(50, async (stillWanted) => (stillWanted(), 'saved'))).resolves.toBe('saved');
  });
});
