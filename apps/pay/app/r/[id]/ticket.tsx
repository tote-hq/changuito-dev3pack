'use client';

import { usePollar } from '@pollar/react';
import { useEffect, useState } from 'react';

import { fakeQrModules } from '../../../lib/fake-qr.ts';
import { statusCopy } from '../../../lib/funding.ts';
import { canSignSolanaFrom, signSolanaTransactionWith, type SolanaSignClient } from '../../../lib/pollar-sign.ts';
import { usdcFromRpc, usdcRose } from '../../../lib/usdc-rpc.ts';

const RPC = 'https://api.devnet.solana.com';
const MINT = '4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU';
const RETRY = 'No se confirmó el pago. Intentá de nuevo.';
const LIVE_SIGN = 'Sign in to your wallet to confirm the payment';

export function Ticket({
  id,
  concept,
  amountArs,
  quotedUsdc,
  wallet,
  status,
  demo,
}: {
  id: string;
  concept: string;
  amountArs: number;
  quotedUsdc: number;
  wallet: string;
  status: string;
  demo: boolean;
}) {
  const { isAuthenticated, getClient, wallets } = usePollar();
  const client = getClient() as SolanaSignClient;
  const payer = solanaAddress(wallets);
  const canSign = canSignSolanaFrom(client);
  const ready = (isAuthenticated || Boolean(payer)) && canSign && Boolean(payer);
  const [done, setDone] = useState(status === 'paid');
  const [line, setLine] = useState<string | null>(status === 'transfer_signed' ? statusCopy('transfer_signed') : null);
  const [busy, setBusy] = useState(status === 'transfer_signed' && !demo);
  const modules = fakeQrModules(id);

  useEffect(() => {
    if (demo || status !== 'transfer_signed' || done || !ready || !payer) return;
    const payerAddress = payer;
    const signal = { cancelled: false };
    void run(signal);
    return () => {
      signal.cancelled = true;
    };

    async function run(flag: { cancelled: boolean }) {
      try {
        const before = rememberedBefore(id) ?? (await readUsdc(wallet));
        if (flag.cancelled) return;
        if (before === null) {
          setBusy(false);
          setLine(RETRY);
          return;
        }
        rememberBefore(id, before);
        const tx = await storedTx(id, wallet, payerAddress);
        if (flag.cancelled) return;
        if (tx) await sendTx(await signSolanaTransactionWith(client, tx));
        const rose = await pollRise(flag, wallet, before, quotedUsdc);
        if (flag.cancelled) return;
        setBusy(false);
        if (rose) setDone(true);
        else setLine(RETRY);
      } catch {
        if (flag.cancelled) return;
        setBusy(false);
        setLine(RETRY);
      }
    }
  }, [client, demo, done, id, payer, quotedUsdc, ready, status, wallet]);

  async function onPaid() {
    if (busy || done) return;
    if (demo) {
      setBusy(true);
      setLine(null);
      try {
        const res = await fetch('/api/demo-paid', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ id }),
        }).catch(() => null);
        const payload = res ? await res.json().catch(() => null) : null;
        const paid =
          Boolean(res?.ok) &&
          payload &&
          typeof payload === 'object' &&
          (payload as { status?: unknown }).status === 'paid';
        setBusy(false);
        if (paid) setDone(true);
        else setLine(RETRY);
      } catch {
        setBusy(false);
        setLine(RETRY);
      }
      return;
    }
    if (!ready || !payer) {
      setLine(LIVE_SIGN);
      return;
    }
    setBusy(true);
    setLine(statusCopy('transfer_signed'));
    try {
      const before = await readUsdc(wallet);
      if (before === null) {
        setBusy(false);
        setLine(RETRY);
        return;
      }
      rememberBefore(id, before);
      const blockhash = await latestBlockhash();
      if (!blockhash) {
        setBusy(false);
        setLine(RETRY);
        return;
      }
      const res = await fetch('/api/treasury-transfer', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ id, wallet, blockhash, payer }),
      }).catch(() => null);
      const payload = res ? await res.json().catch(() => null) : null;
      const tx = payload && typeof payload === 'object' && typeof (payload as { tx?: unknown }).tx === 'string'
        ? (payload as { tx: string }).tx
        : '';
      if (!res || !res.ok || !tx) {
        setBusy(false);
        setLine(RETRY);
        return;
      }
      const sent = await sendTx(await signSolanaTransactionWith(client, tx));
      if (!sent) {
        const after = await readUsdc(wallet);
        setBusy(false);
        if (usdcRose(before, after, quotedUsdc)) setDone(true);
        else setLine(RETRY);
        return;
      }
      const rose = await pollRise({ cancelled: false }, wallet, before, quotedUsdc);
      setBusy(false);
      if (rose) setDone(true);
      else setLine(RETRY);
    } catch {
      setBusy(false);
      setLine(RETRY);
    }
  }

  const cells = [];
  for (let y = 0; y < modules.length; y += 1) {
    const row = modules[y] ?? [];
    for (let x = 0; x < row.length; x += 1) {
      if (!row[x]) continue;
      cells.push(<rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} />);
    }
  }

  return (
    <section lang="es">
      <svg className="ticket-qr" aria-hidden="true" viewBox={`0 0 ${modules.length} ${modules.length}`}>
        <rect width={modules.length} height={modules.length} fill="#ffffff" />
        <g fill="#2a1a14">{cells}</g>
      </svg>
      <h1>{concept}</h1>
      <p>ARS {amountArs}</p>
      <p>{quotedUsdc} USDC</p>
      <p className="ticket-wallet">{wallet}</p>
      {done ? <p data-testid="ticket-done">{statusCopy('paid')}</p> : null}
      {!done && line ? <p data-testid="ticket-line">{line}</p> : null}
      {!done ? (
        <button type="button" className="pay-link" data-testid="ya-pague" disabled={busy} onClick={() => void onPaid()}>
          Ya Pague en el QR
        </button>
      ) : null}
    </section>
  );
}

function solanaAddress(wallets: readonly { chain?: string | null; address?: string | null }[]): string | null {
  for (const item of wallets) {
    if (item.chain !== 'SOLANA') continue;
    const address = typeof item.address === 'string' ? item.address.trim() : '';
    if (address) return address;
  }
  return null;
}

async function rpc(method: string, params: unknown[]): Promise<unknown> {
  const res = await fetch(RPC, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  return res.json();
}

async function latestBlockhash(): Promise<string | null> {
  const body = await rpc('getLatestBlockhash', [{ commitment: 'confirmed' }]).catch(() => null);
  const hash = (body as { result?: { value?: { blockhash?: unknown } } } | null)?.result?.value?.blockhash;
  return typeof hash === 'string' ? hash : null;
}

async function readUsdc(wallet: string): Promise<number | null> {
  const body = await rpc('getTokenAccountsByOwner', [wallet, { mint: MINT }, { encoding: 'jsonParsed' }]).catch(() => null);
  return usdcFromRpc(body);
}

async function sendTx(tx: string): Promise<boolean> {
  const body = await rpc('sendTransaction', [tx, { encoding: 'base64' }]).catch(() => null);
  if (!body || typeof body !== 'object') return false;
  if ('error' in body && (body as { error?: unknown }).error) return false;
  return typeof (body as { result?: unknown }).result === 'string';
}

async function storedTx(id: string, wallet: string, payer: string): Promise<string | null> {
  const blockhash = await latestBlockhash();
  if (!blockhash) return null;
  const res = await fetch('/api/treasury-transfer', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ id, wallet, blockhash, payer }),
  }).catch(() => null);
  if (!res || !res.ok) return null;
  const payload = await res.json().catch(() => null);
  const tx = payload && typeof payload === 'object' ? (payload as { tx?: unknown }).tx : null;
  return typeof tx === 'string' ? tx : null;
}

async function pollRise(
  flag: { cancelled: boolean },
  wallet: string,
  before: number,
  quoted: number,
): Promise<boolean> {
  const deadline = Date.now() + 90_000;
  while (Date.now() < deadline) {
    await sleep(3000);
    if (flag.cancelled) return false;
    const after = await readUsdc(wallet);
    if (usdcRose(before, after, quoted)) return true;
  }
  return false;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function rememberBefore(id: string, value: number): void {
  try {
    sessionStorage.setItem(`pay-before:${id}`, String(value));
  } catch {
    // A private window can refuse storage. The poll still uses the value in memory.
  }
}

function rememberedBefore(id: string): number | null {
  try {
    const raw = sessionStorage.getItem(`pay-before:${id}`);
    if (raw === null) return null;
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : null;
  } catch {
    return null;
  }
}
