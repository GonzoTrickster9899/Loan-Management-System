---
description: Remove every emoji from the README, UI, emails, and logs, rewrite that copy in plain language, and add a check that blocks new emoji
argument-hint: "[standard|strict]"
---
# Remove emoji and keep them out

Mode: ${1:-standard}

## Why

The maintainer wants a professional product with no emoji. Emoji in a financial application hurt
the user experience:

- They render differently on each operating system and font, and some show as empty boxes.
- Screen readers read them aloud ("bank, Loan Management System"), which adds noise for blind
  users.
- They change Markdown heading anchors and break table-of-contents links.
- They make a lending product look less serious and less trustworthy.
- In SMS, a single emoji switches the whole message to UCS-2 encoding, which cuts a segment from
  160 to 70 characters and raises the cost.

AGENTS.md rule 1 already forbids new emoji. This task removes the existing ones and adds a guard.

## Modes

- `standard` (default): remove emoji and pictographic symbols everywhere. Keep ordinary typographic
  punctuation (em dash, middle dot, arrows used in prose), the peso sign, and the copyright sign.
- `strict`: everything in `standard`, plus:
  - Replace the decorative box-drawing banners in code comments (`// ─── Title ───`, `═══`) with
    plain comments (`// Title`).
  - Replace the text arrows on buttons ("Next →", "← Back", "View All →") with words, or with an
    icon component placed beside the words.
  - Make the development email banner in `server/config/email.js` plain ASCII.
  - The project-structure tree in the README may keep its box-drawing characters; it is a diagram,
    not decoration.

## Inventory

This inventory comes from a scan on 2026-11-25 of branch development-1.1.0. Re-run the scan first,
because the list may have changed.

| File | Lines | What is there |
|------|-------|---------------|
| README.md | 1, 7, 24, 26, 39, 74, 83, 90, 102, 113, 126, 135, 195, 232, 247, 320, 406, 429, 481 | An emoji at the start of each heading |
| README.md | 117 | Up-down arrow symbols in the architecture diagram |
| README.md | 487 | Footer "Built with" followed by a heart emoji |
| client/src/pages/Login.jsx | 34 | Padlock emoji used as the toast icon on the 2FA step |
| server/server.js | 106, 113 | Rocket in the startup log; explosion in the unhandled-rejection log |
| server/config/database.js | 11, 25 | Check mark and cross mark in the connection logs |
| server/config/email.js | 8 | Envelope in the development email banner |
| server/seeds/seedAdmin.js | 31, 34, 68 | Check marks and a warning sign |
| server/utils/emailTemplates.js | 25, 40, 48, 64, 76, 83 | Bank in the email header, waving hand, alarm clocks, party popper |

## Replacement rules

1. **README headings.** Delete the emoji and the space after it. Then fix the table of contents,
   because GitHub anchors change: `#-features` becomes `#features`, and `#-installation--setup`
   becomes `#installation--setup`. Check every in-page link with a small script that computes
   GitHub heading slugs and compares them with the links.
2. **README diagram.** Redraw it with plain ASCII (`|`, `<->`, `-->`), or replace it with a short
   list.
3. **README footer.** Use a plain sentence ("Built with the MERN stack and DaisyUI") or delete it.
4. **Toasts.** Remove the emoji icon. Use react-hot-toast's default style, or pass an icon
   component from `react-icons/hi2` (for example `HiOutlineShieldCheck`) as the icon option.
   Suggested copy: "Enter the 6-digit code from your authenticator app."
5. **Logs.** Use plain prefixes and keep the information, never secrets. For example:
   - `[server] Listening on port 5000 (development)`
   - `[db] Connected to <host>`
   - `[db] Connection failed: <message>`
   - `[email:dev] To: <address> Subject: <subject>`
   - `[seed] Created admin user <email>`
   - `[seed] WARNING: Change the default password after the first login.`
6. **Email templates.**
   - The header shows the text "LoanVault". A logo image can come later.
   - Headings have no emoji, for example "Welcome, <name>".
   - Notice boxes start with plain bold text, for example "This link expires in 24 hours."
   - Remove the decorative tagline "Secure • Reliable • Professional".
   - Keep the copyright sign in the footer.
7. **Meaning stays the same.** Change only the decoration and the wording around it. Do not drop
   information such as expiry times or warnings.
8. **No exclamation-heavy replacements.** Do not swap the emoji for "!!!" or for capitals.

## Guard against regressions

1. Add `scripts/check-no-emoji.mjs`, a Node script with no dependencies:
   - List tracked files with `git ls-files`. Skip binary files, images, fonts, and lockfiles.
   - Scan each line with `/\p{Extended_Pictographic}/u`. Also flag U+FE0F (the emoji variation
     selector) and U+200D (zero-width joiner).
   - Allow U+00A9 (copyright), U+00AE (registered), and U+2122 (trademark).
   - In strict mode (`--strict`), also flag box-drawing characters U+2500 to U+257F in `.js` and
     `.jsx` files.
   - Print `file:line:column U+XXXX` for each hit, and exit with code 1 if there are any.
2. Add root scripts `"check:emoji": "node scripts/check-no-emoji.mjs"` and, in strict mode,
   `"check:emoji:strict": "node scripts/check-no-emoji.mjs --strict"`.
3. Add a "No emoji" step to `.github/workflows/ci.yml`. If the workflow does not exist yet, create
   a minimal one that runs only this check, and note it for phase 0.
4. Add one line to README "Contributing": "Do not use emoji in code, UI text, emails, logs, or
   docs. CI runs npm run check:emoji."

## Verify

- `npm run check:emoji` passes (and `check:emoji:strict` in strict mode).
- The README anchor-check script reports no broken links.
- A test, or a one-off script, renders every email template and confirms it contains no
  pictographic characters and still contains its expiry notices.
- Start the server and run the seed, and confirm the logs are plain.
- Build the client, and confirm the 2FA toast shows plain text.

## When you finish

Follow the Definition of Done in AGENTS.md, update row 3 of `.pi/ROADMAP.md`, and list every file
changed, with a before and after sample of one line per file.
