import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { signSolanaTransactionWith, type SolanaSignClient } from '../pollar-sign.ts';

test('the ticket signs with Pollar before every send', () => {
  const source = readFileSync(new URL('../../app/r/[id]/ticket.tsx', import.meta.url), 'utf8');
  assert.match(source, /import \{[^}]*signSolanaTransactionWith[^}]*\} from '\.\.\/\.\.\/\.\.\/lib\/pollar-sign\.ts'/);
  const sends = source.match(/await sendTx\([^;]+/g) ?? [];
  assert.equal(sends.length, 2);
  for (const call of sends) {
    assert.match(call, /await sendTx\(await signSolanaTransactionWith\(/);
    assert.equal(/await sendTx\(\s*tx\s*\)/.test(call), false);
  }
});

test('signSolanaTransactionWith invokes the wallet sign callback', async () => {
  let seen: Uint8Array | null = null;
  const chain: string[] = [];
  const adapter = {
    async signSolanaTransaction(transaction: Uint8Array, cluster?: string) {
      seen = transaction;
      if (cluster) chain.push(cluster);
      const out = new Uint8Array(transaction);
      out[0] = 9;
      return out;
    },
  };
  const client: SolanaSignClient = {
    getWalletType: () => 'pollar',
    getWalletAdapter: () => adapter,
  };
  const raw = Buffer.from('hello').toString('base64');
  const signed = await signSolanaTransactionWith(client, raw);
  assert.ok(seen);
  assert.equal(Buffer.from(seen).toString(), 'hello');
  assert.equal(Buffer.from(signed, 'base64')[0], 9);
  assert.deepEqual(chain, ['solana:devnet']);
});
