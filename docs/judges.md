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
| **Program ID (devnet)** | `<pending>` (runtime env `SOLANA_ESCROW_ID`; not hardcoded) |
| **USDC mint (Circle devnet)** | `4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU` |
| **Demo video** | `<pending public URL>` |
| **Built by** | [Simoneth Gomez](https://www.linkedin.com/in/simonethg/) and [Fabio Laura Yavi](https://www.linkedin.com/in/fabio-laura-yavi/) |
| **Network** | Solana devnet |
| **On-chain program** | Rust custody program in [`programs/custody`](../programs/custody): `lock`, `settle`, `refund` |

---

## 1. The one-paragraph version

Changuito is an AI agent that shops Argentine supermarkets. You ask in plain language (or send a voice note or a photo of a list). It searches a live catalogue over MCP, compares prices, and builds a real cart. A shopper can pay, or send a funding link so someone else pays at [pay.changuito.me](https://pay.changuito.me). The USDC is then held in a Solana devnet program-owned vault until it is settled to the treasury or refunded to the buyer.

---

## 2. Fifteen minutes, in order

| Minutes | Do this | What it shows |
|---|---|---|
| 0-3 | Open [sol.changuito.me](https://sol.changuito.me) in a browser. Sign in with Pollar if you want a wallet, or look around the shopper chat. | The live shopper app, not a landing page. English is the default language. |
| 3-6 | Open [sol.changuito.me/game](https://sol.changuito.me/game). Play a short aisle run, or read the manifest at [`/BYTE_GAME.md`](https://sol.changuito.me/BYTE_GAME.md). | The in-app game shipped this weekend, including Don Changuito as the rival and a house rival when today's aisle has no finished run. |
| 6-9 | Open [pay.changuito.me](https://pay.changuito.me), then skim [`apps/pay`](../apps/pay) and the shopper funding helpers in [`apps/web/lib/funding-link.ts`](../apps/web/lib/funding-link.ts). | Someone else can pay a cart from a link, without installing the shopper app. |
| 9-12 | Read [`programs/custody/README.md`](../programs/custody/README.md) and [`programs/custody/src/lib.rs`](../programs/custody/src/lib.rs). | The new Rust program: lock, settle, refund, no hardcoded program id, Circle devnet USDC. |
| 12-15 | Run the commands in [section 5](#5-verify-it-yourself), and read the "What existed before" section in the [README](../README.md#what-existed-before-and-what-we-built-this-weekend). | Tests you can run yourself, plus a clear split between prior work and this weekend. |

---

## 3. Claim to evidence

| The claim | Where to check it |
|---|---|
| It is a usable app, not a landing | [sol.changuito.me](https://sol.changuito.me) (shopper) and [sol.changuito.me/game](https://sol.changuito.me/game) |
| The catalogue is a real store, not a mock list | [`packages/mcp/`](../packages/mcp) and the shopper chat against a live Día (and Coto, where wired) catalogue |
| A relative can pay a cart from somewhere else | [pay.changuito.me](https://pay.changuito.me), [`apps/pay`](../apps/pay), [`apps/web/lib/funding-link.ts`](../apps/web/lib/funding-link.ts) |
| USDC is held on-chain until settle or refund | [`programs/custody`](../programs/custody); shopper routes under `apps/web/app/api/custody/` and `apps/web/app/api/solana-settle/` |
| The program id is configured, not baked into the crate | `SOLANA_ESCROW_ID` at runtime; see [`programs/custody/README.md`](../programs/custody/README.md). The published id is still `<pending>` in this doc. |
| A second settle cannot pay twice | Unit tests in `programs/custody`, described in that crate's README |
| The shopper gets a wallet without a seed phrase | Pollar sign-in in the shopper app |
| The game talks to Byte Arena through a public manifest | [`BYTE_GAME.md`](../BYTE_GAME.md) and [sol.changuito.me/BYTE_GAME.md](https://sol.changuito.me/BYTE_GAME.md) |
| This weekend's work is separated from older code | [README: what existed before](../README.md#what-existed-before-and-what-we-built-this-weekend) |

---

## 4. What is real, and what is not

| | Status |
|---|---|
| Supermarket catalogue and cart data | **Real** store data over MCP (Día, and Coto where wired) |
| Shopper app, pay page, and game | **Live** at the URLs in section 0 |
| Custody program source and tests | **In this repo.** PR [#20](https://github.com/tote-hq/changuito-dev3pack/pull/20) locks a Coto basket against the deployed devnet program |
| Program ID (devnet) | **Pending publication** in this README (`<pending>`). The worker reads `SOLANA_ESCROW_ID`. |
| USDC used in the demo | **Circle devnet USDC** (no cash value) |
| Pay-link on-ramp | **Sandbox** |
| Completing a live supermarket card charge in every demo path | **Not claimed** for this weekend's cut |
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

You do not need API keys for those unit tests. To run the shopper UI locally, copy `apps/web/.env.example` to `apps/web/.env.local`, fill in the names listed there, and run `npm run dev` (http://localhost:3124). Do not commit secrets.

When the program id is published, replace `<pending>` in the root README and in section 0 of this file, and add a Solscan devnet link for the program plus one lock or settle transaction a reviewer can open.
