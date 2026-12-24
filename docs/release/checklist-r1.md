# Release 1 real-device checklist (TC-073…TC-075, SC-5)

The owner runs this checklist on the reference iPhone and on an iPad before v1.0.0 is tagged
(IU-051, D-31). Fill in every result cell with **pass** or **fail**. For a fail, add what
happened under "Findings". Do not tag v1.0.0 while any item fails.

## Before you start

1. **Deploy the release candidate.** Deploys now run only for `v*` tags (D-31, TC-243).
   - One-time: Settings → Environments → `github-pages` → "Deployment branches and tags" → add the
     tag rule `v*`. Without it, GitHub refuses to deploy a tag to Pages.
   - Push the tag `v1.0.0-rc.2` on the merged `main` commit, or create it as a pre-release on
     GitHub (Releases → Draft a new release → new tag `v1.0.0-rc.2` on `main`).
   - Wait until the Deploy workflow is green. Its smoke job checks that the site serves that
     commit.
2. **Back up your own data.** If the installed app already holds your collection, open it, go to
   Export, choose "Backup file (.rekal)", export it and save it to Files with the share sheet. Item 2.4 restores the checklist deck, which replaces
   the collection; the last step brings yours back.
3. **Download the two test files on each device** (Safari, tap the link, then "Download"; they
   land in Files › Downloads):
   - `https://github.com/lane4swim/learning/raw/main/docs/release/checklist-r1.rekal`: a backup
     with 8 cards, two 4-second tones, an image and a card with math.
   - `https://github.com/lane4swim/learning/raw/main/docs/release/checklist-r1.csv`: 3 notes.
   - For item 2.5: `https://github.com/lane4swim/learning/raw/main/tests/fixtures/backup/v1/basic.recall`,
     a backup with the old extension.

| Device | Model | iOS / iPadOS version | Date | Tester |
| ------ | ----- | -------------------- | ---- | ------ |
| iPhone |       |                      |      |        |
| iPad   |       |                      |      |        |

## 1. Install, launch, offline (TC-073)

| #   | Step                                                                                                                                         | Expected                                                                                                              | iPhone | iPad |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | ------ | ---- |
| 1.1 | Open `https://lane4swim.github.io/learning/` in Safari. Open About (in the More menu).                           | The About screen names Rekal and the commit of the `v1.0.0-rc.2` tag.                                                 |        |      |
| 1.2 | Share → "Add to Home Screen". Check the name and the icon.                                                                                    | The suggested name is "Rekal"; the icon is the app icon.                                                              |        |      |
| 1.3 | Start the app from the Home Screen icon.                                                                                                     | It opens without Safari's address bar (standalone).                                                                   |        |      |
| 1.4 | Look at the top and bottom edges in portrait and in landscape, and at the iPad in split view.                                                | Nothing sits under the notch, the Dynamic Island or the home indicator; the navigation stays reachable.               |        |      |
| 1.5 | Restore the checklist deck (item 2.4 first if you prefer), then turn on Airplane Mode, close the app fully and start it again.                | It starts offline, shows the deck list, and you can study the "Offline" cards to the end of the session.             |        |      |
| 1.6 | Turn Airplane Mode off again. Leave the installed app **unused for 8 days**, then open it.                                                    | The collection is still there (same decks and card counts). Fill in this cell after the 8 days; the rest need not wait. |        |      |

## 2. Files, backups, share sheet (TC-074)

| #   | Step                                                                                                                                         | Expected                                                                                                              | iPhone | iPad |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | ------ | ---- |
| 2.1 | Import → choose file. The picker shows Files.                                                                                                 | `checklist-r1.rekal` and `checklist-r1.csv` can be selected; neither is greyed out.                                   |        |      |
| 2.2 | Choose `checklist-r1.csv`, keep the suggested mapping and import.                                                                            | "Import finished": 3 notes added to the deck "CSV checklist".                                                         |        |      |
| 2.3 | Export → "Backup file (.rekal)" → export → the share sheet opens → "Save to Files".                                                                      | The file is named `rekal-backup-YYYY-MM-DD-HHmm.rekal` and is saved to Files.                                         |        |      |
| 2.4 | Import → choose `checklist-r1.rekal` → Restore → "Replace collection".                                                                                     | The preview shows 8 notes and "includes media"; "Restore finished". The deck list shows the 8 cards in "Default".     |        |      |
| 2.5 | Import → choose `basic.recall` (old extension), look at the preview, then cancel.                                                            | The preview shows a backup (3 notes); cancelling leaves the collection unchanged.                                     |        |      |
| 2.6 | On the iPhone, save a backup to Files (2.3) and AirDrop it, or move it through iCloud Drive, to the iPad. Restore it there.                   | The iPad shows the same decks and card counts as the iPhone.                                                          |        |      |

## 3. Audio, media and math (TC-075, FR-064)

Use the "Default" deck from the checklist backup.

| #   | Step                                                                                                                                         | Expected                                                                                                              | iPhone | iPad |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | ------ | ---- |
| 3.1 | Study now. On the card "Tone on the front", tap Show answer.                                                                                 | The second, higher tone plays after the reveal without another tap.                                                   |        |      |
| 3.2 | Answer it with Again so that it comes back, wait for it, and see whether the first tone plays on its own when the card appears after an answer. | The first tone plays after the answer; where iOS blocks autoplay, a play button appears and plays it when tapped.     |        |      |
| 3.3 | Close the app fully, start it again and open the same card: before you tap anything on the page, look for the play button.                  | With no tap yet, the app shows a play button instead of playing; tapping it plays the tone.                           |        |      |
| 3.4 | While a tone plays, drag its position or replay it a few times.                                                                              | It plays from the right place each time (the service worker answers `Range` requests).                               |        |      |
| 3.5 | Open the card "Image card".                                                                                                                  | The blue "R1" image shows, also in Airplane Mode.                                                                     |        |      |
| 3.6 | Open the card "Math: …" and show the answer. | The front shows Euler's identity e^iπ + 1 = 0 with every symbol (not just "Math:"); the back adds the integral ∫₀¹ x dx = ½ on its own line. Also in Airplane Mode. | | |
| 3.7 | Add → type `\(a^2 + b^2 = c^2\)` into Front → Preview (or Ctrl+Shift+P / ⌘⇧P on an iPad keyboard). | The preview shows the formula with all symbols, and the Preview button looks pressed. | | |

## Finally

- Restore your own backup from "Before you start" (Import → your file → Restore → "Replace collection").
- Fill in the device table, every result cell, and the sign-off below, then send this file back
  or commit it.

## Findings

(none yet)

## Sign-off

All items pass on both devices: \_\_\_\_\_\_\_\_\_\_ (owner, date). Then tag `v1.0.0` on the same
commit as `v1.0.0-rc.2` (D-31).
