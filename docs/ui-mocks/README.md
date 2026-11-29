# UI mocks

Branded mocks of the live Changuito pages for the Dev3pack submission. They follow the designs on [sol.changuito.me](https://sol.changuito.me), [sol.changuito.me/game](https://sol.changuito.me/game), and [pay.changuito.me](https://pay.changuito.me), using official brand colors (`#FAFAF7`, `#2A1A14`, `#F4B942`, `#E07A5F`) and the approved wordmark and mascot only.

These are clean mocks, not screenshots of a real session. They do not show personal data, wallet addresses, emails, or payment amounts.

The shop mock uses the live sunflower top bar (wordmark on the left, Email and Google on the right), as the shop header appeared on 28 November 2026. A separate, unpushed branch is changing that header; this folder does not preview that work.

## Pages

| View | File | Live URL |
|---|---|---|
| Shop | [shop.png](shop.png) | [sol.changuito.me](https://sol.changuito.me) |
| Sign in (Pollar, email or Google) | [sign-in.png](sign-in.png) | same origin, before the cart can continue |
| Game | [game.png](game.png) | [sol.changuito.me/game](https://sol.changuito.me/game) |
| Pay | [pay.png](pay.png) | [pay.changuito.me](https://pay.changuito.me) |

![Shop](shop.png)

![Sign in](sign-in.png)

![Game](game.png)

![Pay](pay.png)

## Shopper flow

The game is optional. After a funding link is paid, the shopper locks USDC in the custody program until settle or refund.

![Shopper flow](flow.png)

Vector version: [flow.svg](flow.svg).

```mermaid
flowchart LR
  Shop["1. Shop<br/>sol.changuito.me"] --> SignIn["2. Sign in<br/>Pollar, email or Google"]
  SignIn --> Chat["3. Shop chat<br/>Build and confirm a cart"]
  Chat --> Game["4. Game optional<br/>sol.changuito.me/game"]
  Chat --> Pay["5. Pay link<br/>pay.changuito.me"]
  Game --> Pay
  Pay --> Lock["6. Lock<br/>Solana devnet custody"]
```
