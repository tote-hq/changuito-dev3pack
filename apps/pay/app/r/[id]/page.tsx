import { demoCheckout } from '../../../lib/config.ts';
import { openFunding, UNAVAILABLE_COPY } from '../../../lib/funding.ts';
import { rampFromEnv, type UnavailableReason } from '../../../lib/ramp.ts';
import { getStore } from '../../../lib/store.ts';
import { Ticket } from './ticket.tsx';
import { PayWallet } from './wallet.tsx';

function unavailablePage(id: string, reason: UnavailableReason) {
  console.warn(`pay.unavailable reason=${reason} id=${id}`);
  return (
    <main>
      <h1>Unavailable</h1>
      <p>{UNAVAILABLE_COPY}</p>
    </main>
  );
}

export default async function FundingPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ wallet?: string }>;
}) {
  const { id } = await params;
  const { wallet = '' } = await searchParams;
  if (!process.env.DATABASE_URL) return unavailablePage(id, 'no_db');
  const store = getStore();
  const row = await store.get(id);
  const opened = await openFunding(row, wallet, new Date(), rampFromEnv());
  if (opened.patch) await store.save(id, opened.patch);
  const view = opened.view;

  if (view.kind === 'missing') {
    return (
      <main>
        <h1>Link not found</h1>
        <p>This funding link does not exist.</p>
      </main>
    );
  }
  if (view.kind === 'mismatch') {
    return (
      <main>
        <h1>Link refused</h1>
        <p>This link does not match the cart.</p>
      </main>
    );
  }
  if (view.kind === 'expired') {
    return (
      <main>
        <h1>Link expired</h1>
        <p>This link has expired.</p>
      </main>
    );
  }
  if (view.kind === 'over_limit') {
    return (
      <main>
        <h1>Over the demo limit</h1>
        <p>This cart is over the demo limit, so no payment was started.</p>
      </main>
    );
  }
  if (view.kind === 'under_minimum') {
    return (
      <main>
        <h1>Below the demo minimum</h1>
        <p>This cart is below the sandbox minimum, so no payment was started.</p>
      </main>
    );
  }
  if (view.kind === 'unavailable') return unavailablePage(id, view.reason);

  const demo = await demoCheckout();
  return (
    <main>
      <PayWallet>
        <Ticket
          id={view.id}
          concept={view.concept}
          amountArs={view.amountArs}
          quotedUsdc={view.quotedUsdc}
          wallet={view.wallet}
          status={view.status}
          demo={demo}
        />
      </PayWallet>
    </main>
  );
}
