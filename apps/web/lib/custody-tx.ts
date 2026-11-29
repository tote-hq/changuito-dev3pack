/**
 * Unsigned v0 transactions for the custody program.
 *
 * Account order follows programs/custody. The buyer pays the fee and the
 * rent. CreateIdempotent runs first so the vault token account exists; the
 * program moves USDC and does not create that account itself.
 */
import { createHash, createPrivateKey, sign } from 'node:crypto';

import { base58Decode, lockData, refundData, RESOLVER, settleData, TREASURY, USDC_MINT } from './funding-link.ts';

const TOKEN_PROGRAM = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';
const ATA_PROGRAM = 'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL';
const SYSTEM_PROGRAM = new Uint8Array(32);
const ED_P = (1n << 255n) - 19n;
const ED_D = 37095705934669439343138083508754565189542113879843219016388785533085940283555n;

export interface BuiltTx {
  /** Wire transaction, one zero signature, base64. The buyer signs this. */
  transaction: string;
  message: Uint8Array;
  buyer: Uint8Array;
  vault: Uint8Array;
  buyerToken: Uint8Array;
  vaultToken: Uint8Array;
}

export function buildLockTransaction(input: {
  programId: string;
  buyer: string;
  orderId: Uint8Array;
  amount: bigint;
  basket: Uint8Array;
  recentBlockhash: Uint8Array;
}): BuiltTx {
  const program = mustKey(input.programId);
  const buyer = mustKey(input.buyer);
  const mint = mustKey(USDC_MINT);
  const tokenProgram = mustKey(TOKEN_PROGRAM);
  const ataProgram = mustKey(ATA_PROGRAM);
  const vault = findProgramAddress([Buffer.from('vault'), input.orderId], program).address;
  const buyerToken = associatedToken(buyer, mint, tokenProgram, ataProgram);
  const vaultToken = associatedToken(vault, mint, tokenProgram, ataProgram);
  const keys = [buyer, buyerToken, vault, vaultToken, tokenProgram, mint, SYSTEM_PROGRAM, ataProgram, program];
  const message = compileV0({
    header: { signers: 1, readonlySigned: 0, readonlyUnsigned: 5 },
    keys,
    recentBlockhash: input.recentBlockhash,
    instructions: [
      { programIndex: 7, accounts: [0, 1, 0, 5, 6, 4], data: Uint8Array.of(1) },
      { programIndex: 7, accounts: [0, 3, 2, 5, 6, 4], data: Uint8Array.of(1) },
      {
        programIndex: 8,
        accounts: [0, 1, 2, 3, 4, 5, 6],
        data: lockData(input.orderId, input.amount, input.basket),
      },
    ],
  });
  return {
    transaction: Buffer.from(wireTransaction(message, 1)).toString('base64'),
    message,
    buyer,
    vault,
    buyerToken,
    vaultToken,
  };
}

export function buildResolverTransaction(input: {
  kind: 'settle' | 'refund';
  programId: string;
  recentBlockhash: Uint8Array;
  vault: Uint8Array;
  order: Uint8Array;
  buyer: Uint8Array;
}): { transaction: string; message: Uint8Array } {
  const program = mustKey(input.programId);
  const resolver = mustKey(RESOLVER);
  const mint = mustKey(USDC_MINT);
  const tokenProgram = mustKey(TOKEN_PROGRAM);
  const ataProgram = mustKey(ATA_PROGRAM);
  const vaultToken = associatedToken(input.vault, mint, tokenProgram, ataProgram);
  const data = input.kind === 'settle' ? settleData() : refundData();
  const counterparty =
    input.kind === 'settle'
      ? mustKey(TREASURY)
      : input.buyer;
  const counterToken = associatedToken(counterparty, mint, tokenProgram, ataProgram);
  const keys = [resolver, counterparty, input.vault, vaultToken, counterToken, tokenProgram, mint, program];
  const message = compileV0({
    header: { signers: 1, readonlySigned: 0, readonlyUnsigned: 3 },
    keys,
    recentBlockhash: input.recentBlockhash,
    instructions: [{ programIndex: 7, accounts: [0, 1, 2, 3, 4, 5, 6], data }],
  });
  return { transaction: Buffer.from(wireTransaction(message, 1)).toString('base64'), message };
}

/** Sign with the 64-byte Solana secret. The message is what gets signed. */
export function signMessage(message: Uint8Array, secret: string): Uint8Array {
  const raw = base58Decode(secret);
  if (raw.length !== 64) throw new Error('SOLANA_RESOLVER_SECRET must be a Solana secret key');
  const pkcs8 = Buffer.concat([
    Buffer.from('302e020100300506032b657004220420', 'hex'),
    Buffer.from(raw.subarray(0, 32)),
  ]);
  const key = createPrivateKey({ key: pkcs8, format: 'der', type: 'pkcs8' });
  return new Uint8Array(sign(null, Buffer.from(message), key));
}

export function attachSignature(transaction: string, signature: Uint8Array): string {
  const wire = Buffer.from(transaction, 'base64');
  if (signature.length !== 64 || wire.length < 1 + 64) throw new Error('bad signature');
  const out = Uint8Array.from(wire);
  out.set(signature, 1);
  return Buffer.from(out).toString('base64');
}

export interface DecodedLock {
  signer: Uint8Array;
  orderId: Uint8Array;
  amount: bigint;
  basket: Uint8Array;
}

/** The lock instruction inside a signed or unsigned wire transaction. */
export function decodeLock(transaction: string, programId: string): DecodedLock | null {
  let wire: Uint8Array;
  try {
    wire = Uint8Array.from(Buffer.from(transaction, 'base64'));
  } catch {
    return null;
  }
  if (wire.length < 1 + 64 + 3) return null;
  const sigs = wire[0];
  if (sigs !== 1) return null;
  const message = wire.subarray(1 + 64);
  if (message[0] !== 0x80) return null;
  const program = mustKey(programId);
  // version byte, then the three header counts, then the account list.
  let offset = 4;
  const keyCount = readCompact(message, offset);
  if (!keyCount) return null;
  offset = keyCount.next;
  const keys: Uint8Array[] = [];
  for (let i = 0; i < keyCount.value; i += 1) {
    if (offset + 32 > message.length) return null;
    keys.push(message.slice(offset, offset + 32));
    offset += 32;
  }
  offset += 32;
  const ixCount = readCompact(message, offset);
  if (!ixCount) return null;
  offset = ixCount.next;
  for (let i = 0; i < ixCount.value; i += 1) {
    if (offset >= message.length) return null;
    const programIndex = message[offset]!;
    offset += 1;
    const accounts = readCompact(message, offset);
    if (!accounts) return null;
    offset = accounts.next + accounts.value;
    const data = readCompact(message, offset);
    if (!data) return null;
    const bytes = message.slice(data.next, data.next + data.value);
    offset = data.next + data.value;
    const owner = keys[programIndex];
    if (!owner || !bytesEqual(owner, program) || bytes.length < 1 + 32 + 8 + 32 || bytes[0] !== 0) continue;
    const signer = keys[0];
    if (!signer) return null;
    return {
      signer,
      orderId: bytes.slice(1, 33),
      amount: Buffer.from(bytes.buffer, bytes.byteOffset + 33, 8).readBigUInt64LE(0),
      basket: bytes.slice(41, 73),
    };
  }
  return null;
}

/**
 * The first signature must be Ed25519 by `buyer` over the message bytes.
 * WebCrypto only: this does not ask a Solana RPC.
 */
export async function verifyLockSignature(transaction: string, buyer: Uint8Array): Promise<boolean> {
  if (buyer.length !== 32) return false;
  let wire: Uint8Array;
  try {
    wire = Uint8Array.from(Buffer.from(transaction, 'base64'));
  } catch {
    return false;
  }
  if (wire.length < 1 + 64 + 3 || wire[0] !== 1) return false;
  const signature = wire.slice(1, 65);
  const message = wire.slice(1 + 64);
  try {
    const key = await crypto.subtle.importKey('raw', buyer.slice(), { name: 'Ed25519' }, false, ['verify']);
    return await crypto.subtle.verify('Ed25519', key, signature, message);
  } catch {
    return false;
  }
}

export function findProgramAddress(seeds: Uint8Array[], programId: Uint8Array): { address: Uint8Array; bump: number } {
  for (let bump = 255; bump >= 0; bump -= 1) {
    const hash = createHash('sha256');
    for (const seed of seeds) hash.update(seed);
    hash.update(Uint8Array.of(bump));
    hash.update(programId);
    hash.update('ProgramDerivedAddress');
    const address = new Uint8Array(hash.digest());
    if (!isOnCurve(address)) return { address, bump };
  }
  throw new Error('no program address');
}

export function isOnCurve(publicKey: Uint8Array): boolean {
  if (publicKey.length !== 32) return false;
  const bytes = publicKey.slice();
  const signBit = (bytes[31]! & 0x80) !== 0;
  bytes[31] = bytes[31]! & 0x7f;
  let y = 0n;
  for (let i = 0; i < 32; i += 1) y |= BigInt(bytes[i]!) << (8n * BigInt(i));
  if (y >= ED_P) return false;
  const y2 = mod(y * y);
  const u = mod(y2 - 1n);
  const v = mod(ED_D * y2 + 1n);
  const x2 = mod(u * modInv(v));
  if (x2 === 0n) return !signBit;
  return modPow(x2, (ED_P - 1n) / 2n) === 1n;
}

function associatedToken(owner: Uint8Array, mint: Uint8Array, tokenProgram: Uint8Array, ataProgram: Uint8Array): Uint8Array {
  return findProgramAddress([owner, tokenProgram, mint], ataProgram).address;
}

function compileV0(input: {
  header: { signers: number; readonlySigned: number; readonlyUnsigned: number };
  keys: Uint8Array[];
  recentBlockhash: Uint8Array;
  instructions: { programIndex: number; accounts: number[]; data: Uint8Array }[];
}): Uint8Array {
  if (input.recentBlockhash.length !== 32) throw new Error('blockhash');
  const parts: Uint8Array[] = [
    Uint8Array.of(0x80, input.header.signers, input.header.readonlySigned, input.header.readonlyUnsigned),
    compact(input.keys.length),
    ...input.keys,
    input.recentBlockhash,
    compact(input.instructions.length),
  ];
  for (const ix of input.instructions) {
    parts.push(Uint8Array.of(ix.programIndex));
    parts.push(compact(ix.accounts.length), Uint8Array.from(ix.accounts));
    parts.push(compact(ix.data.length), ix.data);
  }
  parts.push(compact(0));
  return concat(parts);
}

function wireTransaction(message: Uint8Array, signatures: number): Uint8Array {
  return concat([compact(signatures), new Uint8Array(64 * signatures), message]);
}

function compact(value: number): Uint8Array {
  const out: number[] = [];
  let rest = value;
  while (rest > 0x7f) {
    out.push((rest & 0x7f) | 0x80);
    rest >>= 7;
  }
  out.push(rest);
  return Uint8Array.from(out);
}

function readCompact(bytes: Uint8Array, offset: number): { value: number; next: number } | null {
  let value = 0;
  let shift = 0;
  let cursor = offset;
  for (let i = 0; i < 3; i += 1) {
    if (cursor >= bytes.length) return null;
    const byte = bytes[cursor]!;
    cursor += 1;
    value |= (byte & 0x7f) << shift;
    if ((byte & 0x80) === 0) return { value, next: cursor };
    shift += 7;
  }
  return null;
}

function concat(parts: Uint8Array[]): Uint8Array {
  const size = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(size);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

function mustKey(value: string): Uint8Array {
  const key = base58Decode(value);
  if (key.length !== 32) throw new Error('solana address');
  return key;
}

function bytesEqual(left: Uint8Array, right: Uint8Array): boolean {
  if (left.length !== right.length) return false;
  for (let i = 0; i < left.length; i += 1) if (left[i] !== right[i]) return false;
  return true;
}

function mod(value: bigint): bigint {
  const out = value % ED_P;
  return out >= 0n ? out : out + ED_P;
}

function modPow(base: bigint, exp: bigint): bigint {
  let result = 1n;
  let cursor = mod(base);
  let left = exp;
  while (left > 0n) {
    if (left & 1n) result = mod(result * cursor);
    cursor = mod(cursor * cursor);
    left >>= 1n;
  }
  return result;
}

function modInv(value: bigint): bigint {
  return modPow(value, ED_P - 2n);
}
