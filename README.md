# changuito

**An agent that shops Argentine supermarkets. This submission holds the basket's USDC on Solana devnet.**

You ask for a basket in plain language. The agent searches Día and Coto, compares prices, and builds a cart. Pollar gives the shopper a Solana wallet and an ARS on-ramp into Circle devnet USDC. A custody program on Solana devnet holds that USDC for one Coto cart. The shopper signs the lock. The server does not yet send settle or refund.

The public repository is [github.com/tote-hq/changuito-dev3pack](https://github.com/tote-hq/changuito-dev3pack). A judge should start at [docs/judges.md](docs/judges.md).

## Tracks

**Best Agentic App on Solana.** The agent does the shopping: it calls MCP tools against the live catalogue, compares the chains, and builds the cart. It never sets a price. The server reads prices from the catalogue. Solana does the money: the custody program holds Circle devnet USDC for that cart, and the shopper signs `lock`. First place is 250 USDC. AI and Solana each do real work.

**Best Solana app powered by Pollar.** Pollar is the wallet and the ramp in front of that cart. This repo uses the Pollar SDK, `@pollar/core` and `@pollar/react`. It does not use the Pollar MCP gateway, and it does not call `mcp.api.pollar.xyz`. First place is 350 USDC. Second place is 150 USDC.

The demo configuration is `solana_enabled` true and `stellar_enabled` false. Stellar code is still in the tree. It is not the chain this demo runs on. [docs/stellar.md](docs/stellar.md) describes that path.

## Product

changuito is a chat agent for Argentine supermarket shopping. The shopper app is `apps/web`, on the Cloudflare Worker `changuito-sol` ([sol.changuito.me](https://sol.changuito.me)). The pay app is `apps/pay`, on the Worker `changuito-pay` ([pay.changuito.me](https://pay.changuito.me)). Postgres on Supabase is the data store. Both apps are Workers. A basket can be built before a wallet exists. Paying and locking need the Pollar session.

| | Does | Does not |
|---|---|---|
| **The agent** | Searches Día and Coto over MCP and chooses which products to show. Render tools take identifiers. The server fills the price (`apps/web/lib/agent/render-tools.ts`). | Sign a transaction, or put an amount on chain. |
| **Solana** | Holds Circle devnet USDC. The buyer signs `lock` on the custody program. | Search the catalogue. Settle and refund are not broadcast by the app today. |
| **Pollar** | Login, the shopper's Solana address, and the sandbox ARS on-ramp into that wallet. | Choose the cart. There is no second wallet stack, and there is no off-ramp in this repo. |

The payment story for this submission is a **Coto** basket. Día stays a store the agent can shop.

## User flow

1. Open the shopper and sign in with Pollar (email or Google). `apps/web` mounts `PollarProvider` from `@pollar/react`. The Solana address is the one that session returns (`solanaAddressFrom` in `apps/web/lib/funding-link.ts`).
2. Ask for a Coto basket. The agent searches the live catalogue and returns a cart. Prices on the card come from the server.
3. Fund that Pollar Solana wallet with Circle devnet USDC. On the cart, copy the funding link. `apps/pay` opens Pollar's sandbox on-ramp at `https://sandbox-anchor.pollar.xyz` (ARS in, USDC out, into the wallet the session already has). The ramp token stays in the pay worker. The in-app faucet grants a Stellar address and is not this step.
4. On that Coto cart, choose **Proceed to checkout** when it is shown, and press **Lock USDC**. The shopper signs the lock. The custody status line shows **USDC locked**, with **View on explorer** for that signature on Solana devnet.
5. Stop there for the demo. Settle and refund are not sent. `POST /api/solana-settle` does not broadcast either instruction. When a resolver check would otherwise send, that route returns `409` with `the custody program is not deployed yet`.

## Pollar

| | |
|---|---|
| **Where** | Shopper `apps/web` for login and the wallet. Pay app `apps/pay` for the on-ramp. |
| **SDK** | `@pollar/core` and `@pollar/react`. The shopper reads the Solana address from the SDK session. |
| **On-ramp** | Sandbox only. Origin `https://sandbox-anchor.pollar.xyz`. Fiat in is ARS. Out is Circle devnet USDC to the Pollar Solana wallet. |
| **Off-ramp** | Not part of this demo. This repo does not call one. |
| **Not used** | The Pollar MCP gateway. Nothing here calls `mcp.api.pollar.xyz`. |

Host env names, with no values in this file: `NEXT_PUBLIC_POLLAR_API_KEY` on the shopper, `SANDBOX_RAMP_TOKEN` on the pay worker. The full name list is `apps/web/.env.example` and the pay worker bindings. Do not commit a filled env file.

## Custody program

Changuito custody on Solana devnet. One cart, one vault. `lock` moves USDC in and is signed by the buyer. `settle` would send it to the treasury and `refund` would send it back. Both would be signed by the resolver. The app does not broadcast those two. Settle, when it exists, pays the treasury, not the supermarket.

| | |
|---|---|
| **Program** | [`uzandcgMEK3KZUVFchPw7FUwJNyeh7Ae9Law9sxoncL`](https://explorer.solana.com/address/uzandcgMEK3KZUVFchPw7FUwJNyeh7Ae9Law9sxoncL?cluster=devnet) |
| **Cluster** | `https://api.devnet.solana.com` |
| **Instructions** | `0` lock, signed by the buyer. `1` settle and `2` refund, signed by the resolver. The shopper route that would send `1` or `2` does not. |
| **USDC mint** | `4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU` (Circle devnet) |
| **Resolver** | `5zeMdzZCXkCHbTwvoxtEHRHCP5fe7MLc4fHgG54ENhUD` |
| **Treasury** | `9TNtBk4RL2dmYdffqfudhLGc1DEtnHc8nmw7yWcD2ctc` |

If this program changes, upgrade `uzandcgMEK3KZUVFchPw7FUwJNyeh7Ae9Law9sxoncL` in place. Do not deploy a second program. The upgrade authority keypair is held locally and is not in git.

Clients pass the id as `SOLANA_ESCROW_ID`. The source is `programs/custody`. The landing stats page links a different address, `BFa1gZL9kVVo8Mq5gaDRM5RiCG4NDiyHLbpymfXvLz9d`. That address is not this custody program.

`POST /api/custody/lock` builds the unsigned lock. The shopper signs it with the Pollar Solana wallet. `POST /api/custody/submit` sends the signed lock. `CustodyStatus` in `apps/web/components/CustodyStatus.tsx` is the line that shows **USDC locked** and the devnet explorer link.

## Run it

Node 22 (`.nvmrc`). From a clone of this repository:

```bash
npm install
cp apps/web/.env.example apps/web/.env.local
npm run dev
npm run dev -w @changuito/pay
```

The shopper listens on port 3124. The pay app listens on port 3126. Set `ANTHROPIC_API_KEY` for the agent and `NEXT_PUBLIC_POLLAR_API_KEY` for Pollar login. Custody reads `SOLANA_ESCROW_ID`, `SOLANA_RPC_URL`, `USDC_ARS_RATE`, and `SOLANA_RESOLVER_SECRET` from the host env. `DATABASE_URL` is the Supabase Postgres connection. None of those values belong in git.

```bash
npm test
npm run typecheck -w @changuito/web
npm run build
```

## Demo video

**Demo video (2 minutes or less):** not recorded in this repo.

```
DEMO_VIDEO_URL=
```

Recording the video is outside this documentation. Do not treat any other cut in the repository as this video.

## What is still in the tree

Stellar classic payments, a Soroban escrow, and Horizon are still in the repository. The demo leaves them off with `stellar_enabled` false. [docs/stellar.md](docs/stellar.md) and [docs/stellar-report.md](docs/stellar-report.md) describe that path. They are not a claim that Stellar was removed.
