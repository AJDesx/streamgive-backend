import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/notifications/service.js', () => ({ dispatchNotification: vi.fn() }));
vi.mock('../../src/stellar/rpc.js', () => ({ callContract: vi.fn() }));

import { prisma } from '../../src/db.js';
import { handleDonationVaultEvent } from '../../src/indexer/handlers/donationVault.js';
import { handleNgoRegistryEvent } from '../../src/indexer/handlers/ngoRegistry.js';
import { dispatchNotification } from '../../src/notifications/service.js';
import { callContract } from '../../src/stellar/rpc.js';
import { fakeAddress, resetDb } from '../helpers/db.js';
import { addressScVal, makeEvent, symbolScVal, u64ScVal } from '../helpers/events.js';

// Topics the contracts publish that no handler consumes. The default branch of
// each handler must ignore them: a throw here would be recorded as a dead
// letter by the worker, so these assert both that nothing is written and that
// nothing throws.
async function expectNothingWritten() {
  expect(await prisma.streamEvent.count()).toBe(0);
  expect(await prisma.stream.count()).toBe(0);
  expect(await prisma.donor.count()).toBe(0);
  expect(await prisma.ngo.count()).toBe(0);
  expect(await prisma.indexerDeadLetter.count()).toBe(0);
  expect(dispatchNotification).not.toHaveBeenCalled();
  expect(callContract).not.toHaveBeenCalled();
}

describe('unknown topic dispatch', () => {
  afterEach(async () => {
    vi.mocked(dispatchNotification).mockClear();
    vi.mocked(callContract).mockReset();
    await resetDb();
  });

  describe('donation-vault handler', () => {
    it('ignores a topic it does not know', async () => {
      await expect(
        handleDonationVaultEvent(
          makeEvent([symbolScVal('not_a_topic'), u64ScVal(1n)], u64ScVal(0n)),
        ),
      ).resolves.toBeUndefined();
      await expectNothingWritten();
    });

    it.each(['feeset', 'sweep', 'memoset', 'unpause', 'reduce'])(
      'ignores the contract topic %s',
      async (topic) => {
        await expect(
          handleDonationVaultEvent(makeEvent([symbolScVal(topic), u64ScVal(1n)], u64ScVal(0n))),
        ).resolves.toBeUndefined();
        await expectNothingWritten();
      },
    );

    it('ignores an unknown topic that carries no further topic values', async () => {
      await expect(
        handleDonationVaultEvent(makeEvent([symbolScVal('feeset')], u64ScVal(0n))),
      ).resolves.toBeUndefined();
      await expectNothingWritten();
    });
  });

  describe('ngo-registry handler', () => {
    const owner = fakeAddress('A');

    it('ignores a topic it does not know', async () => {
      await expect(
        handleNgoRegistryEvent(
          makeEvent([symbolScVal('not_a_topic'), addressScVal(owner)], symbolScVal('x')),
        ),
      ).resolves.toBeUndefined();
      await expectNothingWritten();
    });

    it.each(['renamed', 'unregist', 'removed', 'rejected'])(
      'ignores the contract topic %s',
      async (topic) => {
        await expect(
          handleNgoRegistryEvent(
            makeEvent([symbolScVal(topic), addressScVal(owner)], symbolScVal('x')),
          ),
        ).resolves.toBeUndefined();
        await expectNothingWritten();
      },
    );

    it.each(['init', 'propadmin', 'regrpause', 'updelay'])(
      'ignores the contract topic %s, which has no owner topic value',
      async (topic) => {
        await expect(
          handleNgoRegistryEvent(makeEvent([symbolScVal(topic)], symbolScVal('x'))),
        ).resolves.toBeUndefined();
        await expectNothingWritten();
      },
    );
  });
});
