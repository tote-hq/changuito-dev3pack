# changuito documentation

changuito is a chat agent that shops Argentine supermarkets. This Dev3pack submission runs on Solana devnet. Pollar, through `@pollar/core` and `@pollar/react`, is the wallet and the sandbox ARS on-ramp. The shopper signs a Coto lock on the custody program. The demo configuration is `solana_enabled` true and `stellar_enabled` false.

Stellar code is still in the repository. It is not the chain the demo runs on.

## For judges

Read these two first.

| Document | What it is |
|---|---|
| [../README.md](../README.md) | Product idea, user flow, how Pollar is integrated, the custody program, how to run it, and the empty demo-video slot. |
| [judges.md](judges.md) | The one path to follow, step by step, with the file next to each claim. |

## Not the demo chain

These documents describe the Stellar path. That path stays in the tree and is off in the demo configuration. Do not read them as the chain this submission runs on.

| Document | What it is |
|---|---|
| [stellar.md](stellar.md) | Stellar technologies still in the repository. |
| [stellar-report.md](stellar-report.md) | A record of the Stellar testnet checkout. |

## Other documents

| Document | What it is |
|---|---|
| [ui-mocks/](ui-mocks/) | Branded mocks of the shop, sign-in, game, and pay pages, plus the shopper flow. |
| [architecture/](architecture/) | System diagram of the technologies this repo actually uses (Mermaid, SVG, and PNG). |
| [architecture.md](architecture.md) | System boundaries. The payment section still describes the Stellar rail that remains in the code. |
| [flows.md](flows.md) | Older checkout flows, including that Stellar rail. |
| [tech-stack.md](tech-stack.md) | Dependencies, data stores, and environment variable names. |
| [e2e.md](e2e.md) | Playwright smoke and what it does not cover. |
| [sandbox.md](sandbox.md) | Sandbox notes. |
| [manual-checkout.md](manual-checkout.md) | A manual checkout note. |
| [payment-session-proposal.md](payment-session-proposal.md) | A proposal, not the demo path. |

Deploy notes are in [../DEPLOY.md](../DEPLOY.md). The custody program source is [../programs/custody](../programs/custody). The program id, the devnet cluster, and the rule to upgrade that same id are in the [README](../README.md).

Public repository: [github.com/tote-hq/changuito-dev3pack](https://github.com/tote-hq/changuito-dev3pack).
