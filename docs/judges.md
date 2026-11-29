# Reviewing changuito

One path through the Dev3pack submission. The demo is Solana devnet. The agent shops Día and Coto. Pollar is the wallet and the ARS on-ramp. The shopper signs a Coto lock on the custody program. Settle and refund are not sent.

The short version is the [README](../README.md). This file is the same path with the file next to each step. The demo configuration is `solana_enabled` true and `stellar_enabled` false. Stellar code is still in the tree. It is not this path.

## Facts

| | |
|---|---|
| **Project** | changuito, an agent that shops Argentine supermarkets. The payment demo is a Coto basket on Solana devnet. |
| **Repository** | [github.com/tote-hq/changuito-dev3pack](https://github.com/tote-hq/changuito-dev3pack) |
| **Shopper** | [sol.changuito.me](https://sol.changuito.me), app `apps/web`, Worker `changuito-sol` |
| **Pay** | [pay.changuito.me](https://pay.changuito.me), app `apps/pay`, Worker `changuito-pay` |
| **Data** | Supabase Postgres |
| **Tracks** | Best Agentic App on Solana. Best Solana app powered by Pollar, through the Pollar SDK, not the Pollar MCP gateway. |
| **Program** | [`uzandcgMEK3KZUVFchPw7FUwJNyeh7Ae9Law9sxoncL`](https://explorer.solana.com/address/uzandcgMEK3KZUVFchPw7FUwJNyeh7Ae9Law9sxoncL?cluster=devnet) on `https://api.devnet.solana.com` |
| **USDC** | Circle devnet `4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU` |
| **Wallet and ramp** | `@pollar/core` and `@pollar/react`. Sandbox on-ramp origin `https://sandbox-anchor.pollar.xyz`. |
| **Demo video** | Not recorded. The empty slot is in the [README](../README.md#demo-video). Two minutes or less. |

Upgrade `uzandcgMEK3KZUVFchPw7FUwJNyeh7Ae9Law9sxoncL` in place. Do not deploy a second program. The upgrade authority keypair is held locally and is not in git.

The landing stats page links `BFa1gZL9kVVo8Mq5gaDRM5RiCG4NDiyHLbpymfXvLz9d`. That address is not the custody program.

## The path

Do these in order. The funding link sits on a cart, so the basket exists before the on-ramp can be copied.

| Step | Do this | What it shows |
|---|---|---|
| 1 | Open [sol.changuito.me](https://sol.changuito.me) and sign in with Pollar (email or Google). | `apps/web` mounts `PollarProvider`. The Solana address is read from that session in `apps/web/lib/funding-link.ts`. There is no second wallet stack. |
| 2 | Ask for a Coto basket. | The agent calls MCP tools against Día and Coto. Prices on the card are filled by the server from catalogue identifiers (`apps/web/lib/agent/render-tools.ts`). The model does not set them. |
| 3 | On the cart, copy the funding link and complete Pollar's sandbox on-ramp. | `apps/pay` posts to `https://sandbox-anchor.pollar.xyz`. ARS in, Circle devnet USDC out, into the Pollar Solana wallet. The ramp token stays on the pay worker (`SANDBOX_RAMP_TOKEN`). The in-app faucet is a Stellar grant and is not this step. |
| 4 | On that Coto cart, choose **Proceed to checkout**, then press **Lock USDC** and sign. | `POST /api/custody/lock` builds the unsigned lock. The Pollar wallet signs it. `POST /api/custody/submit` sends it. `CustodyStatus` shows **USDC locked** and **View on explorer**, a Solana devnet transaction link. |
| 5 | Leave settle and refund alone. | `POST /api/solana-settle` does not broadcast settle or refund. When a resolver check would otherwise send, it returns `409` with `the custody program is not deployed yet`. |

Resolver `5zeMdzZCXkCHbTwvoxtEHRHCP5fe7MLc4fHgG54ENhUD`. Treasury `9TNtBk4RL2dmYdffqfudhLGc1DEtnHc8nmw7yWcD2ctc`. Those are public addresses. A settle, when the app sends one, pays the treasury, not Día or Coto. It does not send one today.

## What to check in the repo

| Claim | Where |
|---|---|
| Pollar is the wallet | `apps/web/components/WalletProvider.tsx` (`@pollar/react`, `@pollar/core`) |
| The Solana address comes from that session | `solanaAddressFrom` in `apps/web/lib/funding-link.ts` |
| The ARS on-ramp is Pollar's sandbox | `apps/pay/lib/ramp.ts` |
| The Pollar MCP gateway is not used | No call to `mcp.api.pollar.xyz` |
| The buyer signs lock for a Coto cart | `apps/web/app/api/custody/lock/route.ts`, `apps/web/app/api/custody/submit/route.ts`, `apps/web/components/CustodyStatus.tsx` |
| Settle and refund are not sent | `apps/web/app/api/solana-settle/route.ts` returns `409` and does not broadcast |
| The program id is the one in the table | `programs/custody`, cluster `https://api.devnet.solana.com` |
| Stellar is still here and off for the demo | [stellar.md](stellar.md). Flags `solana_enabled` true, `stellar_enabled` false. |

## Limits, stated as they are

The Coto lock is part of this path. The shopper can sign it on devnet and open the transaction on a devnet explorer.

Settle and refund are a current limit, not a hidden step. `POST /api/solana-settle` returns `409` with `the custody program is not deployed yet` and broadcasts neither. There is no date for that changing.

The demo video is not in this repository. The README leaves an empty slot and does not invent a URL.

Stellar was not removed. The documents under "Not the demo chain" in [the docs index](README.md) describe code that is still in the tree.
