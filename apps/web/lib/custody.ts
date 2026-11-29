/**
 * Coto custody on Solana devnet: the decisions that do not touch a chain.
 *
 * The program id, the RPC and the ARS rate are secrets. A missing one skips
 * the lock, the settle and the refund. Nothing here reads a browser field
 * named custody_status. The vault account is what marks a row locked.
 */
import { createHash } from 'node:crypto';

import { inLang, type Lang } from './lang.ts';

export const LOCK_TTL_MS = 15 * 60 * 1000;
export const USDC_DECIMALS = 6;

export const LOCKED_CART_COPY = {
  en: 'This cart is locked. Pay first, or wait for the refund to change it.',
  es: 'Este carrito está bloqueado. Pagá primero, o esperá el reembolso para cambiarlo.',
} as const;

export type CustodyStatus = 'locked' | 'paying' | 'settled' | 'refunded';
export type ShopChain = 'solana' | 'stellar';

export interface ChainFlags {
  solana: boolean;
  stellar: boolean;
}

const STATUS: readonly CustodyStatus[] = ['locked', 'paying', 'settled', 'refunded'];

export function isCustodyStatus(value: unknown): value is CustodyStatus {
  return typeof value === 'string' && (STATUS as readonly string[]).includes(value);
}

/** One enabled chain, or the shopper's choice when both are on. */
export function selectedChain(flags: ChainFlags, choice: ShopChain | null): ShopChain | null {
  if (choice === 'solana' && flags.solana) return 'solana';
  if (choice === 'stellar' && flags.stellar) return 'stellar';
  if (flags.solana && !flags.stellar) return 'solana';
  if (flags.stellar && !flags.solana) return 'stellar';
  return null;
}

export function custodySecretsReady(env: {
  SOLANA_ESCROW_ID?: string;
  SOLANA_RPC_URL?: string;
  USDC_ARS_RATE?: string;
}): boolean {
  return Boolean(env.SOLANA_ESCROW_ID?.trim() && env.SOLANA_RPC_URL?.trim() && env.USDC_ARS_RATE?.trim());
}

/**
 * Card total in centavos, divided by `USDC_ARS_RATE`, rounded up to 6 decimals,
 * as USDC base units. The rate is ARS per 1 USDC. Shipping is not an input.
 */
export function arsCentavosToUsdcBase(centavos: number, rate: string): bigint | null {
  if (!Number.isSafeInteger(centavos) || centavos <= 0) return null;
  const parsed = parsePositiveDecimal(rate);
  if (!parsed) return null;
  const product = BigInt(centavos) * 10_000n * parsed.den;
  const base = (product + parsed.num - 1n) / parsed.num;
  if (base <= 0n || base > 0xffff_ffff_ffff_ffffn) return null;
  return base;
}

export function sha256Bytes(text: string): Uint8Array {
  return new Uint8Array(createHash('sha256').update(text, 'utf8').digest());
}

export function orderIdForCart(cartId: string): Uint8Array {
  return sha256Bytes(cartId);
}

export function basketHashForCard(cardPrint: string): Uint8Array {
  return sha256Bytes(cardPrint);
}

export function bytesToHex(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('hex');
}

export function hexToBytes(hex: string): Uint8Array | null {
  if (!/^[0-9a-f]{64}$/i.test(hex)) return null;
  return Uint8Array.from(Buffer.from(hex, 'hex'));
}

/** While the vault is Locked. `paying` is still Locked on chain. */
export function cartChangeBlocked(status: CustodyStatus | null): boolean {
  return status === 'locked' || status === 'paying';
}

export function lockedCartMessage(lang: Lang): string {
  return inLang(lang, LOCKED_CART_COPY);
}

export function payMayStart(status: CustodyStatus | null): boolean {
  return status === 'locked';
}

export interface DueRow {
  custody_status: string | null;
  custody_locked_at: string | null;
}

/** Cron input. `paying` is never due, however old the lock is. */
export function dueForRefund(row: DueRow, now: number, ttlMs = LOCK_TTL_MS): boolean {
  if (row.custody_status !== 'locked') return false;
  if (!row.custody_locked_at) return false;
  const at = Date.parse(row.custody_locked_at);
  if (!Number.isFinite(at)) return false;
  return now - at > ttlMs;
}

export function reissuedCotoCartId(uuid: string): string {
  return `coto-${uuid}`;
}

export function cartAfterRefund<T>(input: { cartId: string; lines: readonly T[]; nextId: string }): {
  cartId: string;
  lines: T[];
} {
  return {
    cartId: input.nextId,
    lines: input.lines.map((line) => line),
  };
}

export type VaultPhase = 'empty' | 'locked' | 'settled' | 'refunded';

export interface ParsedVault {
  status: VaultPhase;
  buyer: Uint8Array;
  amount: bigint;
  basket: Uint8Array;
  order: Uint8Array;
}

const VAULT_LEN = 1 + 32 + 8 + 32 + 32;

export function parseVaultAccount(data: Uint8Array): ParsedVault | null {
  if (data.length < VAULT_LEN) return null;
  const head = data.subarray(0, VAULT_LEN);
  let zeros = true;
  for (const byte of head) {
    if (byte !== 0) {
      zeros = false;
      break;
    }
  }
  if (zeros) {
    return {
      status: 'empty',
      buyer: new Uint8Array(32),
      amount: 0n,
      basket: new Uint8Array(32),
      order: new Uint8Array(32),
    };
  }
  const status = vaultPhase(head[0]);
  if (!status) return null;
  const buyer = head.slice(1, 33);
  const amount = Buffer.from(head.buffer, head.byteOffset + 33, 8).readBigUInt64LE(0);
  return {
    status,
    buyer,
    amount,
    basket: head.slice(41, 73),
    order: head.slice(73, 105),
  };
}

function vaultPhase(tag: number | undefined): VaultPhase | null {
  if (tag === 1) return 'locked';
  if (tag === 2) return 'settled';
  if (tag === 3) return 'refunded';
  return null;
}

export interface LockExpectation {
  amount: bigint;
  basket: Uint8Array;
  buyer: Uint8Array;
}

/**
 * Locked only when the account itself says so. A field on the request is not
 * an argument: callers must not pass one.
 */
export function confirmedCustodyStatus(vault: ParsedVault | null, expected: LockExpectation): 'locked' | null {
  if (!vault || vault.status !== 'locked') return null;
  if (vault.amount !== expected.amount) return null;
  if (!bytesEqual(vault.basket, expected.basket)) return null;
  if (!bytesEqual(vault.buyer, expected.buyer)) return null;
  return 'locked';
}

export function bytesEqual(left: Uint8Array, right: Uint8Array): boolean {
  if (left.length !== right.length) return false;
  let diff = 0;
  for (let i = 0; i < left.length; i += 1) diff |= left[i]! ^ right[i]!;
  return diff === 0;
}

export function showCustodyLock(input: {
  configured: boolean;
  orderable: boolean;
  chain: ShopChain | null;
  canSign: boolean;
  usdcBase: bigint | null;
  lockAmount: bigint | null;
  status: CustodyStatus | null;
}): boolean {
  if (!input.configured || !input.orderable) return false;
  if (input.chain !== 'solana' || !input.canSign) return false;
  if (input.usdcBase === null || input.lockAmount === null) return false;
  if (input.usdcBase < input.lockAmount) return false;
  // A refunded vault cannot be locked again. The new cart id has no row.
  if (input.status !== null) return false;
  return true;
}

export function solanaPayEnabled(chain: ShopChain | null, status: CustodyStatus | null): boolean {
  if (chain !== 'solana') return true;
  return status === null || status === 'locked';
}

/**
 * Holds Proceed to checkout while a lock is in flight, or once the vault has
 * left the payable states. A missing view is not a hold: the click is what
 * creates the lock.
 */
export function cotoPayHeld(input: {
  coto: boolean;
  chain: ShopChain | null;
  status: CustodyStatus | null;
  locking: boolean;
}): boolean {
  if (!input.coto) return false;
  if (input.locking) return true;
  return !solanaPayEnabled(input.chain, input.status);
}

export type CustodyLine =
  | { kind: 'locked' | 'settled' | 'refunded' | 'fee' | 'managed'; stellar: boolean }
  | { kind: 'none' };

export function custodyLine(input: {
  chain: ShopChain | null;
  status: CustodyStatus | null;
  canSign: boolean;
  solLamports: number | null;
  stellarEnabled: boolean;
}): CustodyLine {
  if (input.chain !== 'solana') return { kind: 'none' };
  if (input.status === 'locked' || input.status === 'paying') return { kind: 'locked', stellar: false };
  if (input.status === 'settled') return { kind: 'settled', stellar: false };
  if (input.status === 'refunded') return { kind: 'refunded', stellar: false };
  if (!input.canSign) return { kind: 'managed', stellar: input.stellarEnabled };
  if (input.solLamports === 0) return { kind: 'fee', stellar: false };
  return { kind: 'none' };
}

const LINE_COPY: Record<Exclude<CustodyLine['kind'], 'none' | 'managed'>, Record<Lang, string>> = {
  locked: { en: 'USDC locked', es: 'USDC bloqueado' },
  settled: { en: 'Paid to store', es: 'Pagado al súper' },
  refunded: { en: 'Refunded', es: 'Reembolsado' },
  fee: {
    en: 'You need devnet SOL to pay the network fee.',
    es: 'Necesitás SOL de devnet para pagar la comisión de red.',
  },
};

const MANAGED = {
  en: 'Paying needs an external Solana wallet.',
  es: 'Para pagar hace falta una wallet externa de Solana.',
} as const;

const SWITCH = {
  en: 'You can switch to Stellar.',
  es: 'Podés cambiar a Stellar.',
} as const;

export const EXPLORER_COPY = {
  en: 'View on explorer',
  es: 'Ver en el explorer',
} as const;

export const LOCK_BUTTON_COPY = {
  en: 'Lock USDC',
  es: 'Bloquear USDC',
} as const;

export function custodyLineText(line: CustodyLine, lang: Lang): string | null {
  if (line.kind === 'none') return null;
  if (line.kind === 'managed') {
    const base = inLang(lang, MANAGED);
    return line.stellar ? `${base} ${inLang(lang, SWITCH)}` : base;
  }
  return inLang(lang, LINE_COPY[line.kind]);
}

export function devnetExplorerUrl(signature: string): string {
  return `https://explorer.solana.com/tx/${encodeURIComponent(signature)}?cluster=devnet`;
}

/** The signature the explorer link opens: the latest one the row holds. */
export function latestCustodySignature(row: {
  custody_status: CustodyStatus | null;
  custody_lock_sig: string | null;
  custody_settle_sig: string | null;
  custody_refund_sig: string | null;
}): string | null {
  if (row.custody_status === 'settled') return row.custody_settle_sig || row.custody_lock_sig;
  if (row.custody_status === 'refunded') return row.custody_refund_sig || row.custody_lock_sig;
  return row.custody_lock_sig;
}

function parsePositiveDecimal(raw: string): { num: bigint; den: bigint } | null {
  const value = raw.trim();
  if (!/^\d+(\.\d+)?$/.test(value)) return null;
  const [whole, frac = ''] = value.split('.');
  const digits = `${whole}${frac}`.replace(/^0+/, '') || '0';
  if (digits === '0') return null;
  const num = BigInt(digits);
  const den = 10n ** BigInt(frac.length);
  return { num, den };
}
