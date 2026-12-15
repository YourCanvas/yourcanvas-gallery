# Actions

An action changes something on the site for the person. The engine runs it once per approval of exactly its input;
the format's "Actions" section holds the fields. These are the rules the team's actions keep.

## What an action may be

- Only what was asked: send, reply, draft, archive, label, save, mark done, close. Leave out deleting, admin and
  settings unless asked by name.
- A draft that is never sent is its own action, the same input and read back as its sending twin, its acting click the
  site's save (`gmail/mail.reply.draft`).
- `sendsOut: true` on every action that sends something to someone else (a mail, a reply, a forward, a message, a
  closed issue others see), and on no other.
- `pacing`: `actionsPerDay` and `minActionIntervalMs` only where the site punishes bursts (WhatsApp: 30 a day,
  20 s apart); most sources have none.
- `description`: what it changes, that it waits for approval, what it checks before the click, what it refuses, and
  any side effect (opening a chat marks it read).

## The steps

- Find the target by what the person approved (an id, an exact name), with the site's own search where the target may
  sit past the first page.
- One target or none: when two match (two chats with the same name), the run fails before the click. Check across
  every result, not only the rows drawn.
- `readBack` names the target (the subject and sender of the mail to archive, the chat's name) and every field the
  action typed, so the click lands on what was approved.
- The acting click matches exactly one element. Look for siblings that share its attributes (Send beside "schedule
  message") and pin it by shape or position. Typing has no `press` where Enter would send.
- Before the click, `extract` what is there now (the last message's id). After the click, `wait` for something newer
  than it and `extract` the receipt from that. A receipt that could be an older item leaves the action `uncertain`.

## Confirm

- `confirm` with a list read of the same source that shows the result, paired on the receipt's id and on the approved
  input (`"input": "text"`), so it confirms what was approved and not only what the page showed.
- A confirm search reads far enough to find the item (`limit` 100 on a busy page).
- Where the site gives no way to tell the new result from an older one, say so in the report.

## Tests on the test site

- Done: the right target, one acting click, the receipt confirmed.
- Refused before the click: a page that shows another target or another text.
- Uncertain: the click happens and no new result appears.
- Nothing leaves before the acting click; a draft action never sends.
