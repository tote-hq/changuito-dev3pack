# Reviewing Changuito

A 15 minute path through the **Dev3pack Solana** delivery (27-29 November 2026), with a file, a live URL, or a command behind each claim.

Start here, then use the root [README](../README.md) for setup, scope, and what was built this weekend. Open live links in a browser.

---

## 0. Submission facts

| | |
|---|---|
| **Live app** | [sol.changuito.me](https://sol.changuito.me) |
| **Game** | [sol.changuito.me/game](https://sol.changuito.me/game) |
| **Pay link** | [pay.changuito.me](https://pay.changuito.me) |
| **Byte Arena manifest** | [sol.changuito.me/BYTE_GAME.md](https://sol.changuito.me/BYTE_GAME.md) |
| **Marketing site** | [www.changuito.me](https://www.changuito.me) |
| **Repository** | [github.com/tote-hq/changuito-dev3pack](https://github.com/tote-hq/changuito-dev3pack) (public, MIT) |
| **Seeker Android app** | [v1.0.4-debug on tote-hq/android](https://github.com/tote-hq/android/releases/tag/v1.0.4-debug) |
| **Program ID (devnet)** | [`uzandcgMEK3KZUVFchPw7FUwJNyeh7Ae9Law9sxoncL`](https://solscan.io/account/uzandcgMEK3KZUVFchPw7FUwJNyeh7Ae9Law9sxoncL?cluster=devnet) |
| **Solscan (devnet)** | [solscan.io/account/uzandcgMEK3KZUVFchPw7FUwJNyeh7Ae9Law9sxoncL?cluster=devnet](https://solscan.io/account/uzandcgMEK3KZUVFchPw7FUwJNyeh7Ae9Law9sxoncL?cluster=devnet) |
| **Tests** | [1,100+ automated tests in CI, including 8 Rust custody tests](https://github.com/tote-hq/changuito-dev3pack/actions/runs/46232949466) |
| **Cluster** | `https://api.devnet.solana.com` |
| **USDC mint (Circle devnet)** | `4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU` |
| **Resolver** | `5zeMdzZCXkCHbTwvoxtEHRHCP5fe7MLc4fHgG54ENhUD` |
| **Treasury** | `9TNtBk4RL2dmYdffqfudhLGc1DEtnHc8nmw7yWcD2ctc` |
| **Demo video** | [youtu.be/RoGFLvwj3xw](https://youtu.be/RoGFLvwj3xw) |
| **Built by** | [Simoneth Gomez](https://www.linkedin.com/in/simonethg/) and [Fabio Laura Yavi](https://www.linkedin.com/in/fabio-laura-yavi/) |
| **Network** | Solana devnet |
| **On-chain program** | Rust custody program in [`programs/custody`](../programs/custody): `lock`, `settle`, `refund` |

Upgrade `uzandcgMEK3KZUVFchPw7FUwJNyeh7Ae9Law9sxoncL` in place. Do not deploy a second program. The upgrade authority keypair is held locally and is not in git. Clients pass the id at runtime as `SOLANA_ESCROW_ID`; it is not hardcoded in the crate.

The landing stats page links `BFa1gZL9kVVo8Mq5gaDRM5RiCG4NDiyHLbpymfXvLz9d`. That address is an earlier Anchor escrow. It is not this custody program.

---

## 1. The one-paragraph version

Changuito is an AI agent that shops Argentine supermarkets. You ask in plain language (or send a voice note or a photo of a list). It searches a live catalogue over MCP, compares prices, and builds a real cart. A shopper can pay, or send a funding link so someone else pays at [pay.changuito.me](https://pay.changuito.me). The shopper then signs `lock`, and the USDC is held in a Solana devnet program-owned vault. The program also has `settle` (to the treasury, not the supermarket) and `refund` (back to the buyer).

---

## 2. Fifteen minutes, in order

| Minutes | Do this | What it shows |
|---|---|---|
| 0-3 | Open [sol.changuito.me](https://sol.changuito.me) in a browser. Sign in with Pollar (email or Google) if you want a wallet, or look around the shopper chat. | The live shopper app, not a landing page. English is the default language. `apps/web` mounts `PollarProvider`. The Solana address is read from that session in `apps/web/lib/funding-link.ts`. |
| 3-6 | Open [sol.changuito.me/game](https://sol.changuito.me/game). Play a short aisle run, or read the manifest at [`/BYTE_GAME.md`](https://sol.changuito.me/BYTE_GAME.md). | The in-app game "Jugá vs. un Changuito de IA" shipped this weekend, including Don Changuito as the rival and a house rival when today's aisle has no finished run. |
| 6-9 | Open [pay.changuito.me](https://pay.changuito.me), then skim [`apps/pay`](../apps/pay) and the shopper funding helpers in [`apps/web/lib/funding-link.ts`](../apps/web/lib/funding-link.ts). On a cart, the funding link can open Pollar's sandbox on-ramp. | Someone else can pay a cart from a link, without installing the shopper app. |
| 9-12 | On a funded Coto cart, choose **Proceed to checkout**, press **Lock USDC**, and sign. Then read [`programs/custody/README.md`](../programs/custody/README.md) and [`programs/custody/src/lib.rs`](../programs/custody/src/lib.rs). | `POST /api/custody/lock` builds the unsigned lock. The Pollar wallet signs it. `POST /api/custody/submit` sends it. `CustodyStatus` shows **USDC locked** and **View on explorer**, a Solana devnet transaction link. |
| 12-15 | Run the commands in [section 5](#5-verify-it-yourself), and read the "What existed before" section in the [README](../README.md#what-existed-before-and-what-we-built-this-weekend). | Tests you can run yourself, plus a clear split between prior work and this weekend. |

---

## 3. Claim to evidence

| The claim | Where to check it |
|---|---|
| It is a usable app, not a landing | [sol.changuito.me](https://sol.changuito.me) (shopper) and [sol.changuito.me/game](https://sol.changuito.me/game) |
| The catalogue is a real store, not a mock list | [`packages/mcp/`](../packages/mcp) and the shopper chat against a live Día (and Coto, where wired) catalogue |
| A relative can pay a cart from somewhere else | [pay.changuito.me](https://pay.changuito.me), [`apps/pay`](../apps/pay), [`apps/web/lib/funding-link.ts`](../apps/web/lib/funding-link.ts) |
| The buyer signs lock for a Coto cart | [`apps/web/app/api/custody/lock/route.ts`](../apps/web/app/api/custody/lock/route.ts), [`apps/web/app/api/custody/submit/route.ts`](../apps/web/app/api/custody/submit/route.ts), [`apps/web/components/CustodyStatus.tsx`](../apps/web/components/CustodyStatus.tsx) |
| USDC is held on-chain after lock | [`programs/custody`](../programs/custody); program id [`uzandcgMEK3KZUVFchPw7FUwJNyeh7Ae9Law9sxoncL`](https://solscan.io/account/uzandcgMEK3KZUVFchPw7FUwJNyeh7Ae9Law9sxoncL?cluster=devnet) |
| The program id is configured, not baked into the crate | `SOLANA_ESCROW_ID` at runtime; see [`programs/custody/README.md`](../programs/custody/README.md). The published id is in section 0 and in the root README. |
| A second settle cannot pay twice | Unit tests in `programs/custody`, described in that crate's README |
| The shopper gets a wallet without a seed phrase | Pollar sign-in in the shopper app (`@pollar/react`, `@pollar/core`) |
| The game talks to Byte Arena through a public manifest | [`BYTE_GAME.md`](../BYTE_GAME.md) and [sol.changuito.me/BYTE_GAME.md](https://sol.changuito.me/BYTE_GAME.md) |
| This weekend's work is separated from older code | [README: what existed before](../README.md#what-existed-before-and-what-we-built-this-weekend) |
| Stellar is still here and off for the demo | [stellar.md](stellar.md). Flags `solana_enabled` true, `stellar_enabled` false. |

---

## 4. What you can verify

| | Status |
|---|---|
| Supermarket catalogue and cart data | **Real** store data over MCP (Día, and Coto where wired) |
| Shopper app, pay page, and game | **Live** at the URLs in section 0 |
| Custody program source and tests | **In this repo.** PR [#20](https://github.com/tote-hq/changuito-dev3pack/pull/20) locks a Coto basket against the deployed devnet program |
| Program ID (devnet) | **Published:** [`uzandcgMEK3KZUVFchPw7FUwJNyeh7Ae9Law9sxoncL`](https://solscan.io/account/uzandcgMEK3KZUVFchPw7FUwJNyeh7Ae9Law9sxoncL?cluster=devnet) on `https://api.devnet.solana.com`. The worker reads `SOLANA_ESCROW_ID`. |
| USDC used in the demo | **Circle devnet USDC** (no cash value) |
| Pay-link on-ramp | **Sandbox** (origin `https://sandbox-anchor.pollar.xyz`) |
| Settle and refund | Instructions in [`programs/custody`](../programs/custody). A settle pays the treasury, not Día or Coto. |
| Earlier Anchor escrow `BFa1gZL9kVVo8Mq5gaDRM5RiCG4NDiyHLbpymfXvLz9d` | **Pre-hackathon** Solana work. Not the program this submission is about |
| Stellar contracts and `deployments.json` still in the tree | **Pre-hackathon** product. Useful history, not the Dev3pack rail |

---

## 5. Verify it yourself

```bash
git clone https://github.com/tote-hq/changuito-dev3pack
cd changuito-dev3pack
npm install
npm test
npm run typecheck -w @changuito/web
cd programs/custody && cargo test
```

You do not need API keys for those unit tests. To run the shopper UI locally, copy `apps/web/.env.example` to `apps/web/.env.local`, fill in the names listed there, and run `npm run dev` (http://localhost:3124). The pay app is `npm run dev -w @changuito/pay` (http://localhost:3126). Do not commit secrets.

A recorded CI run of 1,100+ automated tests, including 8 Rust custody tests, is at [actions/runs/46232949466](https://github.com/tote-hq/changuito-dev3pack/actions/runs/46232949466).
