/**
 * Signed SPL transfer from the treasury to the shopper.
 *
 * The worker signs. It does not talk to a Solana RPC. The browser submits
 * the wire transaction. This is not the resolver key and not the escrow program.
 */
import { createHash, createPrivateKey, sign } from 'node:crypto';

import { USDC_CAP } from './funding.ts';

export const USDC_MINT = '4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU';
export const TREASURY = '9TNtBk4RL2dmYdffqfudhLGc1DEtnHc8nmw7yWcD2ctc';

const TOKEN_PROGRAM = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';
const ATA_PROGRAM = 'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL';
const MEMO_PROGRAM = 'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr';
const SYSTEM_PROGRAM = new Uint8Array(32);
const USDC_DECIMALS = 6;
const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const ED_P = (1n << 255n) - 19n;
const ED_D = 37095705934669439343138083508754565189542113879843219016388785533085940283555n;

export function buildTreasuryTransfer(input: {
  secret: string;
  destination: string;
  usdc: number;
  blockhash: string | Uint8Array;
  /** Payer public key. Readonly signer. The treasury stays the fee payer. */
  payer: string;
  /** Funding id written into the Memo instruction. */
  id: string;
  /** Public key the secret must match. Production omits this and uses TREASURY. */
  expectedTreasury?: string;
}): string {
  const expected = input.expectedTreasury ?? TREASURY;
  const raw = base58Decode(input.secret);
  if (raw.length !== 64) throw new Error('bad_secret');
  const signer = raw.subarray(32);
  if (base58Encode(signer) !== expected) throw new Error('wrong_treasury');
  if (!Number.isFinite(input.usdc) || input.usdc <= 0) throw new Error('bad_amount');
  if (input.usdc > USDC_CAP) throw new Error('over_limit');

  const treasury = signer;
  const payer = mustKey(input.payer);
  const destination = mustKey(input.destination);
  const mint = mustKey(USDC_MINT);
  const tokenProgram = mustKey(TOKEN_PROGRAM);
  const ataProgram = mustKey(ATA_PROGRAM);
  const memoProgram = mustKey(MEMO_PROGRAM);
  const treasuryAta = ataAddress(treasury, mint);
  const destinationAta = ataAddress(destination, mint);
  const amount = usdcAtoms(input.usdc);

  // Writable signer, readonly signer, writable accounts, then readonly accounts.
  // The treasury is the fee payer, so the payer needs no SOL.
  const keys = [
    treasury,
    payer,
    treasuryAta,
    destinationAta,
    destination,
    mint,
    SYSTEM_PROGRAM,
    tokenProgram,
    ataProgram,
    memoProgram,
  ];
  const message = compileV0({
    header: { signers: 2, readonlySigned: 1, readonlyUnsigned: 6 },
    keys,
    recentBlockhash: blockhashBytes(input.blockhash),
    instructions: [
      { programIndex: 8, accounts: [0, 3, 4, 5, 6, 7], data: Uint8Array.of(1) },
      { programIndex: 7, accounts: [2, 5, 3, 0], data: transferCheckedData(amount) },
      { programIndex: 9, accounts: [1], data: new TextEncoder().encode(input.id) },
    ],
  });
  const unsigned = Buffer.from(wireTransaction(message, 2)).toString('base64');
  return attachSignature(unsigned, signMessage(message, raw));
}

/** Associated token address for an owner and the USDC mint, or any mint bytes. */
export function ataAddress(owner: Uint8Array, mint: Uint8Array): Uint8Array {
  return findProgramAddress([owner, mustKey(TOKEN_PROGRAM), mint], mustKey(ATA_PROGRAM)).address;
}

export function base58Decode(value: string): Uint8Array {
  const bytes = [0];
  for (const char of value) {
    const digit = B58.indexOf(char);
    if (digit < 0) throw new Error('invalid base58');
    let carry = digit;
    for (let i = 0; i < bytes.length; i += 1) {
      carry += bytes[i]! * 58;
      bytes[i] = carry & 0xff;
      carry >>= 8;
    }
    while (carry > 0) {
      bytes.push(carry & 0xff);
      carry >>= 8;
    }
  }
  for (const char of value) {
    if (char !== '1') break;
    bytes.push(0);
  }
  return Uint8Array.from(bytes.reverse());
}

export function base58Encode(bytes: Uint8Array): string {
  const digits = [0];
  for (const byte of bytes) {
    let carry = byte;
    for (let i = 0; i < digits.length; i += 1) {
      carry += digits[i]! << 8;
      digits[i] = carry % 58;
      carry = Math.floor(carry / 58);
    }
    while (carry > 0) {
      digits.push(carry % 58);
      carry = Math.floor(carry / 58);
    }
  }
  let prefix = '';
  for (const byte of bytes) {
    if (byte !== 0) break;
    prefix += '1';
  }
  return prefix + digits.reverse().map((digit) => B58[digit]).join('');
}

function usdcAtoms(usdc: number): bigint {
  const scaled = Math.floor(usdc * 1_000_000 + 1e-6);
  if (!Number.isFinite(scaled) || scaled <= 0) throw new Error('bad_amount');
  return BigInt(scaled);
}

function transferCheckedData(amount: bigint): Uint8Array {
  const data = new Uint8Array(10);
  data[0] = 12;
  new DataView(data.buffer).setBigUint64(1, amount, true);
  data[9] = USDC_DECIMALS;
  return data;
}

function blockhashBytes(blockhash: string | Uint8Array): Uint8Array {
  if (typeof blockhash === 'string') {
    const raw = base58Decode(blockhash);
    if (raw.length !== 32) throw new Error('blockhash');
    return raw;
  }
  if (blockhash.length !== 32) throw new Error('blockhash');
  return blockhash;
}

/** Sign with the 64-byte Solana secret. The message is what gets signed. */
function signMessage(message: Uint8Array, raw: Uint8Array): Uint8Array {
  const pkcs8 = Buffer.concat([
    Buffer.from('302e020100300506032b657004220420', 'hex'),
    Buffer.from(raw.subarray(0, 32)),
  ]);
  const key = createPrivateKey({ key: pkcs8, format: 'der', type: 'pkcs8' });
  return new Uint8Array(sign(null, Buffer.from(message), key));
}

function attachSignature(transaction: string, signature: Uint8Array): string {
  const wire = Buffer.from(transaction, 'base64');
  if (signature.length !== 64 || wire.length < 1 + 64) throw new Error('bad signature');
  const out = Uint8Array.from(wire);
  out.set(signature, 1);
  return Buffer.from(out).toString('base64');
}

function findProgramAddress(seeds: Uint8Array[], programId: Uint8Array): { address: Uint8Array; bump: number } {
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

function isOnCurve(publicKey: Uint8Array): boolean {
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
