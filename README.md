# Changuito

**An AI grocery shopping agent for Argentina, with payments in USDC on Solana.**

You talk to Changuito, send a voice note, or share a photo of your list. It searches a live supermarket catalogue, compares prices, and builds a real cart. You can pay with USDC or a card, or copy a link so someone else pays from wherever they are. On Solana, the shopper signs `lock` and the USDC waits in a program-owned vault. The program also has `settle` (to the treasury) and `refund` (back to the buyer). The app does not broadcast settle or refund yet.

*Changuito* is what an Argentine calls a shopping trolley.

| | |
|---|---|
| **Live app** | [sol.changuito.me](https://sol.changuito.me) |
| **Game** | [sol.changuito.me/game](https://sol.changuito.me/game) |
| **Pay link** | [pay.changuito.me](https://pay.changuito.me) |
| **Byte Arena manifest** | [sol.changuito.me/BYTE_GAME.md](https://sol.changuito.me/BYTE_GAME.md) |
| **Marketing site** | [www.changuito.me](https://www.changuito.me) |
| **Repository** | [github.com/tote-hq/changuito-dev3pack](https://github.com/tote-hq/changuito-dev3pack) (MIT) |
| **Reviewing this?** | **[docs/judges.md](docs/judges.md)** (a 15 minute path through the live demo and the repo) |
| **Program ID (devnet)** | [`uzandcgMEK3KZUVFchPw7FUwJNyeh7Ae9Law9sxoncL`](https://explorer.solana.com/address/uzandcgMEK3KZUVFchPw7FUwJNyeh7Ae9Law9sxoncL?cluster=devnet) |
| **Demo video** | [youtu.be/RoGFLvwj3xw](https://youtu.be/RoGFLvwj3xw) |

This README is written for the [Dev3pack Solana Build Challenge](https://hack.dev3pack.xyz/) (27-29 November 2026). Open the live links in a browser.

---

## The problem

In Argentina, the same grocery item can cost much more at another store. Families already compare prices in one place, buy in another, and pay in a third. When the person who shops is not the person who pays (a relative abroad, a household sharing one budget), paying an Argentine supermarket in pesos through the store's own checkout is even harder.

Changuito puts asking, comparing, and paying in one place, and uses Solana so a payment can be held on-chain until the order is ready.

---

## What the shopper does

1. Open Changuito and sign in with Pollar. A Solana wallet is ready in seconds, with no seed phrase and no browser extension.
2. Optionally play a one-minute aisle game at `/game`. You push the official cart, dodge shelves, pick up products, and try to beat Don Changuito (a Byte Arena AI agent, or a house rival when nobody has finished today's aisle yet). A win can unlock a prize for the grocery run.
3. Build the cart in the chat: type, send a voice note, or send a photo of a list. Changuito searches the live catalogue, compares, and builds the cart. You see the prices, check them, and confirm.
4. When the cart is ready, pay with USDC or with a card, or copy a funding link and send it to someone else. They open [pay.changuito.me](https://pay.changuito.me) and pay from wherever they are.
5. Once the funds are in, the shopper locks the USDC in the custody program. On a Coto cart, choose **Proceed to checkout**, press **Lock USDC**, and sign. `CustodyStatus` shows **USDC locked**, with **View on explorer** for that signature on Solana devnet. In this demo, stop after the lock. Settle and refund exist in the program, but the app does not send them today.

---

## What is on Solana

The Dev3pack work ships a Rust custody program on Solana **devnet** (`programs/custody`). It holds Circle devnet USDC for one cart at a time. The payment story for this submission is a **Coto** basket. Día stays a store the agent can shop.

**Program ID (devnet):** [`uzandcgMEK3KZUVFchPw7FUwJNyeh7Ae9Law9sxoncL`](https://explorer.solana.com/address/uzandcgMEK3KZUVFchPw7FUwJNyeh7Ae9Law9sxoncL?cluster=devnet)

The address is not hardcoded in the program crate. The shopper worker reads it at runtime from `SOLANA_ESCROW_ID`. Clients pass the id from that env name. The source is `programs/custody`. The cluster is `https://api.devnet.solana.com`.

If this program changes, upgrade `uzandcgMEK3KZUVFchPw7FUwJNyeh7Ae9Law9sxoncL` in place. Do not deploy a second program. The upgrade authority keypair is held locally and is not in git.

The landing stats page links a different address, `BFa1gZL9kVVo8Mq5gaDRM5RiCG4NDiyHLbpymfXvLz9d`. That address is an earlier Anchor escrow from before this hackathon. It is not this custody program.

| Role | Public address (already in `programs/custody`) |
|---|---|
| Program (devnet) | [`uzandcgMEK3KZUVFchPw7FUwJNyeh7Ae9Law9sxoncL`](https://explorer.solana.com/address/uzandcgMEK3KZUVFchPw7FUwJNyeh7Ae9Law9sxoncL?cluster=devnet) |
| USDC mint (Circle devnet) | `4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU` |
| Resolver (settle and refund only) | `5zeMdzZCXkCHbTwvoxtEHRHCP5fe7MLc4fHgG54ENhUD` |
| Treasury (settle destination) | `9TNtBk4RL2dmYdffqfudhLGc1DEtnHc8nmw7yWcD2ctc` |

Instructions (first byte): `0` lock, `1` settle, `2` refund.

- **lock** (buyer signs): moves the amount into a program-owned vault keyed by order id, and records buyer, amount, and basket hash. A second lock for the same order is rejected. The buyer pays the rent. The vault PDA is `["vault", order_id]`. `POST /api/custody/lock` builds the unsigned lock. The shopper signs it with the Pollar Solana wallet. `POST /api/custody/submit` sends the signed lock. `CustodyStatus` in `apps/web/components/CustodyStatus.tsx` is the line that shows **USDC locked** and the devnet explorer link.
- **settle** (resolver signs): would move the vault balance to the treasury. A second settle does not pay twice. Settle, when the app sends one, pays the treasury, not the supermarket.
- **refund** (resolver signs): would return the vault balance to the buyer.

The buyer cannot sign `settle` or `refund`. There is no separate fee in this cut: settle would send the whole locked amount to the treasury. The app does not broadcast `settle` or `refund` today. `POST /api/solana-settle` does not send either instruction. When a resolver check would otherwise send, that route returns `409` with `the custody program is not deployed yet`. Clients never embed a deployed address; they pass the program id from `SOLANA_ESCROW_ID`. See [`programs/custody/README.md`](programs/custody/README.md).

---

## Honest scope

This Dev3pack delivery is a **devnet demo**.

- The supermarket catalogue and cart (Día, and Coto where wired) come from live store data over MCP, not a fake inventory.
- Payments on this demo use **Circle devnet USDC**, which has no cash value. The on-ramp behind the pay link is a **sandbox**.
- The new custody program is the on-chain hold for that test USDC. The program id is public above, with a Solana Explorer devnet link. A sample lock transaction can be opened from **View on explorer** after a shopper signs a Coto lock.
- The demo is about building the cart, funding it, and locking the funds. Settle and refund are in the program, but the app does not send them today. The demo does not claim to complete a live supermarket card payment in every path shown this weekend.
- An earlier Solana Anchor escrow (`BFa1gZL9kVVo8Mq5gaDRM5RiCG4NDiyHLbpymfXvLz9d`) and a Stellar build already existed before this hackathon. They are not what this submission asks you to judge first. See the section below.

---

## What existed before, and what we built this weekend

Changuito started in September 2026. **Before 27 November 2026** we already had:

- the shopping agent and its MCP server for Argentine VTEX supermarkets (Día, and later Coto);
- a Stellar build (testnet USDC, escrow, and shopper app);
- a Solana devnet build with an earlier Anchor escrow, program id `BFa1gZL9kVVo8Mq5gaDRM5RiCG4NDiyHLbpymfXvLz9d`, made for a previous hackathon;
- the Solana Seeker Android app ([tote-hq/android](https://github.com/tote-hq/android)).

**During the Dev3pack hackathon (27-29 November 2026)** we built:

- a new Rust custody program on Solana devnet: `lock`, `settle`, and `refund` over Circle devnet USDC (`programs/custody`);
- a shopper funding link, so someone else can pay a cart;
- `apps/pay`, the payer page at [pay.changuito.me](https://pay.changuito.me);
- English as the default shopper language;
- locking a Coto basket in the new custody program with the shopper's Pollar Solana wallet (PR [#20](https://github.com/tote-hq/changuito-dev3pack/pull/20)). The program also has settle and refund; the app does not broadcast those two today;
- schema work so wallet addresses can be Solana or Stellar (PR [#26](https://github.com/tote-hq/changuito-dev3pack/pull/26));
- the in-app game "Jugá vs. un Changuito de IA" at `/game` (PRs [#14](https://github.com/tote-hq/changuito-dev3pack/pull/14), [#17](https://github.com/tote-hq/changuito-dev3pack/pull/17), [#18](https://github.com/tote-hq/changuito-dev3pack/pull/18), [#21](https://github.com/tote-hq/changuito-dev3pack/pull/21), [#24](https://github.com/tote-hq/changuito-dev3pack/pull/24), [#25](https://github.com/tote-hq/changuito-dev3pack/pull/25)), including a Byte Arena manifest, a mobile layout, a Play link in the shop menu, and a house rival when nobody has finished today's aisle.

---

## UI mocks

Branded mocks of the shop, sign-in, game, and pay pages, plus a flow of how those views connect, live in [`docs/ui-mocks/`](docs/ui-mocks/). They follow the live designs (the shop mock uses the current sunflower top bar) and do not show personal data or amounts.

## Architecture

![Changuito on Solana: system architecture](docs/architecture/system.png)

The shopper app (`changuito-sol` at [sol.changuito.me](https://sol.changuito.me)) and the pay app (`changuito-pay` at [pay.changuito.me](https://pay.changuito.me)) run as Cloudflare Workers. The game is served from the same shopper origin at `/game`. Game agents can follow the public manifest at [`/BYTE_GAME.md`](https://sol.changuito.me/BYTE_GAME.md).

Pollar is how a shopper gets a Solana wallet and how a payer can use the sandbox on-ramp. The custody program is how the USDC is held on-chain. The agent is how the cart gets built from a real catalogue. Remove the agent or the on-chain hold and this product stops being itself.

The diagram above is also in [`docs/architecture/`](docs/architecture/) as SVG, Mermaid, and a short write-up of every technology verified from this repo (Workers, Postgres or Hyperdrive, Upstash Redis, Pollar, MCP catalogues, LLM providers, Byte Arena, and the Rust custody program on Solana devnet).

---

## Team

- [Simoneth Gomez](https://www.linkedin.com/in/simonethg/) ([GitHub](https://github.com/Simonethg))
- [Fabio Laura Yavi](https://www.linkedin.com/in/fabio-laura-yavi/) ([GitHub](https://github.com/raptor0929))

---

## Setup

Requires **Node 22** (`.nvmrc` pins `22.23.4`). Rust is needed only if you build or test `programs/custody`.

```bash
git clone https://github.com/tote-hq/changuito-dev3pack
cd changuito-dev3pack
npm install

cp apps/web/.env.example apps/web/.env.local
# fill in the agent key and any Pollar key listed in that file
# for lock / settle on Solana, set SOLANA_ESCROW_ID and SOLANA_RPC_URL
# (names only; never commit values)

npm run dev            # http://localhost:3124
npm run dev -w @changuito/pay   # http://localhost:3126
```

The annotated list of environment variable **names** is `apps/web/.env.example`. Do not commit `.env` or `.env.local`. `SOLANA_ESCROW_ID`, `SOLANA_RPC_URL`, `USDC_ARS_RATE`, and `SOLANA_RESOLVER_SECRET` are runtime settings on the shopper worker; they are kept off committed config on purpose. The pay worker also uses `SANDBOX_RAMP_TOKEN` (name only).

The pay app lives in `apps/pay` and is the service behind [pay.changuito.me](https://pay.changuito.me). See that package and `apps/pay/.env.example` for its own names.

To exercise the custody program locally:

```bash
cd programs/custody
cargo test
```

---

## Tests

```bash
npm test                           # shopper, MCP, and related unit tests
npm run typecheck -w @changuito/web
cd programs/custody && cargo test  # lock, settle, refund, rejected second settle
```

`npm test` skips Docker-only cases when Docker is not available, so a machine without Docker can still go green.

---

## Layout

```
apps/web/              shopper app, API routes, and the game (sol.changuito.me)
apps/pay/              payer page for a funding link (pay.changuito.me)
apps/landing/          marketing site (www.changuito.me)
apps/branding/         brand kit (logo, mascot, manuals)
packages/mcp/          supermarket MCP server for Argentine VTEX chains
programs/custody/      Solana Rust program: lock / settle / refund
docs/                  judges path, UI mocks, architecture diagram, and related notes
docs/ui-mocks/         branded page mocks and the shopper flow
docs/architecture/     system diagram (Mermaid, SVG, and PNG)
BYTE_GAME.md           Byte Arena manifest (also served at /BYTE_GAME.md)
```

Some older Stellar contracts, bindings, and deploy docs still live in this tree because the repo started from that product. The demo configuration is `solana_enabled` true and `stellar_enabled` false. For this hackathon, start with `programs/custody`, `apps/pay`, the shopper funding and custody routes, and `/game`. [docs/stellar.md](docs/stellar.md) and [docs/stellar-report.md](docs/stellar-report.md) describe the Stellar path. They are not a claim that Stellar was removed.

### Deeper documentation

| | |
|---|---|
| **[docs/judges.md](docs/judges.md)** | reviewing this in 15 minutes: what to open, and what to check |
| [docs/ui-mocks/](docs/ui-mocks/) | branded mocks of the shop, sign-in, game, and pay pages, plus the shopper flow |
| [docs/architecture/](docs/architecture/) | system diagram of the technologies this repo actually uses (Mermaid, SVG, and PNG) |
| [docs/architecture.md](docs/architecture.md) | earlier system notes (some still describe the Stellar rail) |
| [docs/tech-stack.md](docs/tech-stack.md) | dependencies and environment variable names |
| [programs/custody/README.md](programs/custody/README.md) | custody program accounts and instructions |
| [DEPLOY.md](DEPLOY.md) | deploy notes (Cloudflare Workers and legacy contract steps) |
