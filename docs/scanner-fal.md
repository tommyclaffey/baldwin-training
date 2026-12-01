# Bottle scanner · BiRefNet on fal (Nov 30, 2026)

**Off until `FAL_KEY` is set on Railway.** With it, each bottle cut sends the cropped bottle (never the whole photo) to
fal's hosted BiRefNet and takes back its mask; MobileSAM, the bottle-shape step, edge colours and the beige picture
still run on our server. Code: `server/remotematte.mjs`, used by `server/cutout.mjs` (`models.remote`) and `server/scanner.mjs`.

## Turn it on
1. fal.ai account → Billing (add a card) → API Keys → new key
2. Railway → `baldwin-training` → `web` → Variables → `FAL_KEY` = the key. The service redeploys; nothing else changes
3. Scan one bottle in a demo. Super Admin → Error Log should stay empty

## Settings
| Variable | Default | What it does |
|---|---|---|
| `FAL_KEY` | (none = off) | Turns the hosted edge on |
| `SCANNER_REMOTE` | on | `off` turns it off without removing the key |
| `SCANNER_REMOTE_MS` | 12000 | How long to wait for fal (min 2000) |
| `FAL_BIREFNET_MODEL` | `General Use (Light)` | fal's name for the full BiRefNet general model |

## When fal fails
Any error, a timeout, or a mask we can't read → that cut uses IS-Net on our server instead (as before Nov 30), and the
scan still works. The failure is written to the Error Log as "bottle scanner · BiRefNet (fal) → IS-Net" (so the nightly
check emails Tommy), and fal is skipped for 5 minutes so scans stay quick while it's down.

## Privacy
`sync_mode: true`: the mask comes back in the answer and isn't kept in fal's request history. Only the bottle's crop
is sent. A mask link fal sends back is only fetched from fal's own storage.

## Cost
Roughly $0.001–0.002 a cut (fal's per-compute-second price; not confirmed on fal's price page, Nov 30). A spin is one cut.
