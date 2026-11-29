import assert from 'node:assert/strict';
import { generateKeyPairSync, verify, type KeyObject } from 'node:crypto';
import { test } from 'node:test';

import { ataAddress, base58Decode, base58Encode, buildTreasuryTransfer, TREASURY, USDC_MINT } from '../spl-transfer.ts';

function keypair(): { secret: string; publicKey: KeyObject; address: string; raw: Uint8Array } {
  const generated = generateKeyPairSync('ed25519');
  const seed = generated.privateKey.export({ type: 'pkcs8', format: 'der' }).subarray(-32);
  const raw = Uint8Array.from(generated.publicKey.export({ type: 'spki', format: 'der' }).subarray(-32));
  const secretBytes = new Uint8Array(64);
  secretBytes.set(seed, 0);
  secretBytes.set(raw, 32);
  return {
    secret: base58Encode(secretBytes),
    publicKey: generated.publicKey,
    address: base58Encode(raw),
    raw,
  };
}

function readCompact(bytes: Uint8Array, offset: number): { value: number; next: number } {
  let value = 0;
  let shift = 0;
  let cursor = offset;
  for (let i = 0; i < 3; i += 1) {
    const byte = bytes[cursor];
    if (byte === undefined) throw new Error('compact');
    cursor += 1;
    value |= (byte & 0x7f) << shift;
    if ((byte & 0x80) === 0) return { value, next: cursor };
    shift += 7;
  }
  throw new Error('compact');
}

function bytesEqual(left: Uint8Array, right: Uint8Array): boolean {
  if (left.length !== right.length) return false;
  for (let i = 0; i < left.length; i += 1) if (left[i] !== right[i]) return false;
  return true;
}

function transferChecked(tx: string): { keys: Uint8Array[]; data: Uint8Array; accounts: number[] } {
  const wire = Uint8Array.from(Buffer.from(tx, 'base64'));
  assert.equal(wire[0], 1);
  const message = wire.subarray(65);
  assert.equal(message[0], 0x80);
  let offset = 4;
  const keyCount = readCompact(message, offset);
  offset = keyCount.next;
  const keys: Uint8Array[] = [];
  for (let i = 0; i < keyCount.value; i += 1) {
    keys.push(message.slice(offset, offset + 32));
    offset += 32;
  }
  offset += 32;
  const ixCount = readCompact(message, offset);
  offset = ixCount.next;
  for (let i = 0; i < ixCount.value; i += 1) {
    const programIndex = message[offset];
    if (programIndex === undefined) throw new Error('instruction');
    offset += 1;
    const accounts = readCompact(message, offset);
    offset = accounts.next;
    const indexes = Array.from(message.slice(offset, offset + accounts.value));
    offset += accounts.value;
    const dataLen = readCompact(message, offset);
    offset = dataLen.next;
    const data = message.slice(offset, offset + dataLen.value);
    offset += dataLen.value;
    if (data[0] === 12) return { keys, data, accounts: indexes };
    void programIndex;
  }
  throw new Error('no TransferChecked');
}

test('a generated treasury signs TransferChecked for the quoted amount', () => {
  const treasury = keypair();
  const shopper = keypair();
  const usdc = 1.25;
  const blockhash = new Uint8Array(32);
  blockhash[0] = 7;
  const tx = buildTreasuryTransfer({
    secret: treasury.secret,
    destination: shopper.address,
    usdc,
    blockhash,
    expectedTreasury: treasury.address,
  });
  const wire = Buffer.from(tx, 'base64');
  const signature = wire.subarray(1, 65);
  const message = wire.subarray(65);
  assert.equal(verify(null, message, treasury.publicKey, signature), true);

  const parsed = transferChecked(tx);
  const amount = Buffer.from(parsed.data.buffer, parsed.data.byteOffset + 1, 8).readBigUInt64LE(0);
  assert.equal(amount, BigInt(Math.floor(usdc * 1e6)));
  assert.equal(parsed.data[9], 6);
  const mint = base58Decode(USDC_MINT);
  const source = parsed.keys[parsed.accounts[0] ?? -1];
  const mintAccount = parsed.keys[parsed.accounts[1] ?? -1];
  const destination = parsed.keys[parsed.accounts[2] ?? -1];
  assert.ok(source);
  assert.ok(mintAccount);
  assert.ok(destination);
  assert.equal(bytesEqual(source, ataAddress(treasury.raw, mint)), true);
  assert.equal(bytesEqual(destination, ataAddress(shopper.raw, mint)), true);
  assert.equal(bytesEqual(mintAccount, mint), true);
});

test('a secret that is not the expected treasury is refused', () => {
  const treasury = keypair();
  const shopper = keypair();
  assert.throws(
    () =>
      buildTreasuryTransfer({
        secret: treasury.secret,
        destination: shopper.address,
        usdc: 1,
        blockhash: new Uint8Array(32),
        expectedTreasury: TREASURY,
      }),
    /wrong_treasury/,
  );
});

test('more than 5 USDC is refused', () => {
  const treasury = keypair();
  const shopper = keypair();
  assert.throws(
    () =>
      buildTreasuryTransfer({
        secret: treasury.secret,
        destination: shopper.address,
        usdc: 5.01,
        blockhash: new Uint8Array(32),
        expectedTreasury: treasury.address,
      }),
    /over_limit/,
  );
});
