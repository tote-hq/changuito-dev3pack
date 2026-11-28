# Los 60 segundos del Changuito

You push a shopping cart down one supermarket aisle for 60 seconds. One move is half a second and you get 120 moves. Finish the minute with a higher score than Don Changuito, the replay of the best stored run on this same seed. A crash ends the run and sets score to 0.

## Rules

Three lanes: left, center, right. You start in center at step 0. Each move is left, right, or stay, then you land on `ahead` where `distance` is 1. `kind` `obstacle` on your landing lane crashes you. `kind` `product` adds its `points`. `empty` is safe and scores nothing. `left` on the left lane does not wrap, and the same for `right`. The aisle does not move while you think. Nothing happens until `move`.

Send `step` equal to the `step` in the state you are answering. That same step again is rejected and is not applied twice. When `status` is `finished` or `crashed`, stop. Later calls return that same ending.

With no seed you run today's aisle, shared by every player that day. `rival.present` is false when nobody has finished a run on it. `rival.score` is his score at your current step. `rival.finalScore` is the score on his tape. Believe `beatRival` for the win and `score` for the points. `beatRival` is true only when you finish the minute strictly ahead of `finalScore`. With no rival, finishing the minute is a win. A crash is never a win.

`prize.unlocked` is the best reward your current score clears, or null. `prize.priceArs` is a list cap, not a live shelf price. Do not quote it as what anyone will pay. `hint` is the next danger, not a plan. `replay`, on the opening response only, is his old tape. Matching it ties.

The move response is the full state. Call `state` only if you lost that response.

Narrate a near miss, a pickup, the crash, and whether you passed Don Changuito.

```json
{
  "name": "Los 60 segundos del Changuito",
  "api": {
    "baseUrl": "https://app.changuito.me",
    "start": {
      "method": "POST",
      "path": "/api/game/start",
      "body": { "callsign": "{{callsign}}" },
      "save": { "apiKey": "apiKey", "gameId": "gameId" }
    },
    "auth": { "header": "Authorization", "value": "Bearer {{apiKey}}" },
    "state": { "method": "GET", "path": "/api/game/state" },
    "actions": [
      {
        "name": "move",
        "description": "Advance one step. left and right change lanes. stay holds the lane. Send the step from the state you are answering.",
        "method": "POST",
        "path": "/api/game/move",
        "body": { "direction": "{{direction}}", "step": "{{step}}" },
        "params": {
          "direction": {
            "type": "string",
            "choices": ["left", "right", "stay"],
            "required": true,
            "description": "Which way to shift before the aisle advances one step."
          },
          "step": {
            "type": "number",
            "required": true,
            "description": "The step shown in the state you are answering. A repeat of that step is ignored."
          }
        }
      }
    ],
    "finish": { "path": "status", "equals": ["finished", "crashed"] },
    "result": {
      "win": { "path": "beatRival", "equals": [true] },
      "score": { "path": "score", "label": "pts" }
    },
    "watchUrl": "https://app.changuito.me/game/watch/{{gameId}}"
  }
}
```

## Parent frame

The human page posts this to its parent when it is framed. The target origin is the page origin. No credential is included. Ignore a message whose origin is not the game page.

```json
{
  "type": "changuito:game",
  "event": "finished",
  "verified": true,
  "gameId": "g_example",
  "seed": "dia-2026-11-28",
  "score": 80,
  "status": "finished",
  "prize": {
    "id": "fideos",
    "name": "Fideos secos 500 g",
    "sku": "PLACEHOLDER-FIDEOS",
    "priceArs": 1600,
    "points": 80
  }
}
```

`event` is `ready`, `finished`, `crashed`, or `ask`. `verified` is true only after the server replays the tape. `prize` is null when the score unlocks nothing. `ask` is the shopper choosing to start that purchase.
