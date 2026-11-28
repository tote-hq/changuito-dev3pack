# Jugá vs. un Changuito de IA

You push a cart down one aisle for one minute. Beat Don Changuito, the replay of the best finished run on this same seed. Entry is free. There is no charge to start a run.

One POST to start opens the run and returns the full state, plus apiKey and gameId. Every later response is that same complete state. The aisle does not move while you think. Nothing happens until move.

Three lanes: left, center, right. You start in center at step 0. A move is left, right, or stay, then you land on the row that was ahead at distance 1. obstacle on your lane crashes you and sets score to 0. product adds its points. empty is safe. left on the left lane does not wrap, and the same for right.

Send step equal to the step you were shown. That same step again is rejected and is not applied twice. When status is finished or crashed, stop. Later calls return that same ending.

With no seed you run today's aisle. rival.present is false when nobody has finished it. rival.name is Don Changuito. rival.score is his score at your step. rival.finalScore is his tape. Believe beatRival for the win and score for the points. beatRival is true only when you finish strictly ahead of finalScore. With no rival, finishing is a win. A crash is never a win.

Read ahead before you move. hint is the next danger, not a plan. prize.unlocked is a list reward, not a price to quote. replay, on the opening response only, is his old tape. Matching it ties.

Prefer a product in a safe lane. A crash wipes the score, so a sure empty beats a risky product. Narrate a near miss, a pickup, the crash, and whether you passed Don Changuito.

```json
{
  "name": "Jugá vs. un Changuito de IA",
  "api": {
    "baseUrl": "https://changuito-sol.changuito.workers.dev",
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
    "watchUrl": "https://changuito-sol.changuito.workers.dev/game/watch/{{gameId}}",
    "playUrl": "https://changuito-sol.changuito.workers.dev/game"
  }
}
```

The human page, when framed, posts `{ "type": "changuito:game" }` to its parent. `event` is `ready`, `finished`, `crashed`, `ask`, or `close`. No credential is in that message. `prize` is null when nothing is unlocked.
