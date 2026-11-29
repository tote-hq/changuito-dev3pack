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

function messageOf(tx: string): { wire: Uint8Array; message: Uint8Array } {
  const wire = Uint8Array.from(Buffer.from(tx, 'base64'));
  const sigs = readCompact(wire, 0);
  return { wire, message: wire.subarray(sigs.next + 64 * sigs.value) };
}

function transferChecked(tx: string): { keys: Uint8Array[]; data: Uint8Array; accounts: number[] } {
  const opened = messageOf(tx);
  assert.equal(opened.wire[0], 2);
  const message = opened.message;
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
  const payer = keypair();
  const tx = buildTreasuryTransfer({
    secret: treasury.secret,
    destination: shopper.address,
    usdc,
    blockhash,
    payer: payer.address,
    id: 'funding-id',
    expectedTreasury: treasury.address,
  });
  const opened = messageOf(tx);
  const signature = opened.wire.subarray(1, 65);
  assert.equal(verify(null, opened.message, treasury.publicKey, signature), true);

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
        payer: shopper.address,
        id: 'funding-id',
        expectedTreasury: TREASURY,
      }),
    /wrong_treasury/,
  );
});

test('the payer is required signer 1 and that signature slot stays empty', () => {
  const treasury = keypair();
  const payer = keypair();
  const shopper = keypair();
  const tx = buildTreasuryTransfer({
    secret: treasury.secret,
    destination: shopper.address,
    usdc: 1,
    blockhash: new Uint8Array(32),
    payer: payer.address,
    id: 'funding-id',
    expectedTreasury: treasury.address,
  });
  const opened = messageOf(tx);
  assert.equal(opened.wire[0], 2);
  assert.equal(opened.message[0], 0x80);
  assert.equal(opened.message[1], 2);
  assert.equal(opened.message[2], 1);
  const sig0 = opened.wire.subarray(1, 65);
  const sig1 = opened.wire.subarray(65, 129);
  assert.equal(sig0.some((byte) => byte !== 0), true);
  assert.equal(sig1.every((byte) => byte === 0), true);
  let offset = 4;
  const keyCount = readCompact(opened.message, offset);
  offset = keyCount.next;
  offset += 32;
  const key1 = opened.message.slice(offset, offset + 32);
  assert.equal(base58Encode(key1), payer.address);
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
        payer: shopper.address,
        id: 'funding-id',
        expectedTreasury: treasury.address,
      }),
    /over_limit/,
  );
});
