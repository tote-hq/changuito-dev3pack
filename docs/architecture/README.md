# System architecture

A verified map of the technologies this repository actually uses for the Dev3pack Solana delivery. The diagram is rendered below, and the Mermaid source is also in [system.mmd](system.mmd).

![Changuito on Solana: system architecture](system.png)

Vector version: [system.svg](system.svg).

```mermaid
flowchart TB
  subgraph Clients
    Shopper["Shopper browser<br/>sol.changuito.me"]
    Human["Human at /game<br/>Same shopper origin"]
    Arena["Byte Arena agent<br/>Public /BYTE_GAME.md"]
    Payer["Payer browser<br/>pay.changuito.me"]
  end

  subgraph Cloudflare
    Sol["Worker changuito-sol<br/>sol.changuito.me<br/>shop, chat, game, custody APIs<br/>Workers Rate Limiting, optional Turnstile on some API paths"]
    PayWorker["Worker changuito-pay<br/>pay.changuito.me<br/>funding links"]
  end

  subgraph Services["Services and models"]
    MCP["MCP catalogues<br/>Día and Coto, Argentine VTEX stores"]
    LLM["LLM<br/>Anthropic Claude by default<br/>OpenAI when OPENAI_API_KEY is set"]
    Pollar["Pollar<br/>Sign-in email or Google<br/>Solana wallet and sandbox on-ramp"]
    Redis["Upstash Redis<br/>Chat session history"]
    PG["Postgres<br/>Carts, funding, wallets<br/>DATABASE_URL or Hyperdrive"]
  end

  subgraph Solana["Solana devnet"]
    Custody["Rust custody program<br/>lock / settle / refund<br/>solana-program 1.18, not Anchor<br/>uzandcgMEK3KZUVFchPw7FUwJNyeh7Ae9Law9sxoncL"]
    USDC["Circle devnet USDC<br/>Mint 4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU"]
  end

  Shopper --> Sol
  Human --> Sol
  Arena --> Sol
  Payer --> PayWorker
  Sol --> MCP
  Sol --> LLM
  Sol --> Pollar
  Sol --> Redis
  Sol --> PG
  PayWorker --> Pollar
  PayWorker --> PG
  Sol --> Custody
  Custody --> USDC
```

## What this tree includes

Checked against the code in this repository, not against a guessed stack:

- **Cloudflare Workers:** `changuito-sol` at [sol.changuito.me](https://sol.changuito.me) (shop, chat, game, custody APIs) and `changuito-pay` at [pay.changuito.me](https://pay.changuito.me) (funding links). Workers Rate Limiting covers chat, game, and API paths. Turnstile can still gate some API routes when it is configured; public pages are not behind a human-only wall.
- **Data stores:** Postgres for carts, funding, and wallets, reached through `DATABASE_URL` or a Hyperdrive binding when one is present. Upstash Redis holds chat session history.
- **Auth and wallet:** Pollar (`@pollar/react`). Shoppers sign in with email or Google and get a Solana wallet with no seed phrase. The payer can use the Pollar sandbox on-ramp.
- **Catalogue:** an MCP server for Argentine VTEX stores (Día, and Coto where wired).
- **Models:** Anthropic Claude by default; OpenAI when `OPENAI_API_KEY` is set.
- **Game:** served from the same shopper origin at `/game`, with a public Byte Arena manifest at [`/BYTE_GAME.md`](https://sol.changuito.me/BYTE_GAME.md).
- **Solana devnet:** a custom Rust custody program (`programs/custody`, `solana-program` 1.18) with `lock`, `settle`, and `refund`. Circle devnet USDC mint `4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU`. The public **Program ID (devnet)** is [`uzandcgMEK3KZUVFchPw7FUwJNyeh7Ae9Law9sxoncL`](https://explorer.solana.com/address/uzandcgMEK3KZUVFchPw7FUwJNyeh7Ae9Law9sxoncL?cluster=devnet). The shopper worker reads it at runtime from `SOLANA_ESCROW_ID`.

## What this tree does not include

- Cloudflare D1 and Cloudflare KV are not used. Postgres and Upstash Redis are the stores.
- The custody program is not an Anchor program.
- Shopper auth is Pollar. A leftover kind name in the wallet type is not a Privy dependency.

For earlier Stellar-era notes that have not all been rewritten, see [docs/architecture.md](../architecture.md). For environment variable names, see [docs/tech-stack.md](../tech-stack.md).
