# Patch notes

Each file here (`<id>.json`) is one entry in the in-game News tab and one announcement in Discord (`.github/workflows/news.yml`). Never delete an old note.

## Writing style

Write patch notes in plain, everyday English that any player can understand at a glance — like a short Discord update to guildmates.

- **Lead with what changed.** Say what is different for the player before explaining details or controls.
- **Use clear, familiar terms.** Say "tunnel entrance" and "tunnel exit" (not "way in" or "far mouth"), "click" / "tap" / "press R", and name buttons or menus as they appear in the game.
- **Keep sentences short.** Every sentence in `lines` and `more` must be 25 words or fewer (checked by `apps/town/src/notes-words.test.ts`).
- **Avoid internal or poetic phrasing.** Don't copy code names, internal jargon, or roundabout wording like "as at a joiner" or "one of its own".

## Schema

```json
{
  "id": "my-update",
  "at": "2026-12-02T00:00Z",
  "title": "Short, clear title",
  "lines": ["One or two short sentences summarizing the change."],
  "more": [
    {
      "head": "Optional details heading",
      "points": ["Short bullet explaining how to use it or what else changed."]
    }
  ]
}
```
