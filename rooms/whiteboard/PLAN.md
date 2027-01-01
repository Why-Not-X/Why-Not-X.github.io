# Whiteboard room: plan

A room on the site where visitors draw by hand. The goal is a **shared** board:
visitors see each other's drawings. The site is static (GitHub Pages), so
sharing needs a small backend that does not exist yet.

## Brainstorm

**Shape of the shared board**
- **One big wall.** Every drawing lands on the same square. Lively, but it fills
  up and drawings cover each other.
- **Gallery of tiles.** Each visitor's drawing is its own small card. Easy to
  browse and to moderate, less "whiteboard".
- **Wall in pages.** One wall at a time, archived when full (or monthly). Keeps
  the whiteboard feel and stays readable. *Suggested.*

**Submitting:** draw privately, then press **Add to the board**. Nothing leaves
the device until then. One request per drawing is cheap, easy to rate limit and
easy to approve, and the eraser and undo only ever touch your own work.
Live drawing (seeing others' pens move) costs much more and cannot be checked
before it appears, so it is not planned.

**Later ideas:** sign your drawing with initials, a weekly prompt ("draw a
robot"), replay a drawing stroke by stroke, pin favourites, save as PNG, a
bigger board with pan and zoom, pen pressure.

## Backend options

Limits checked in January 2027. Check again before building.

| | Cloudflare Worker + D1 | Supabase | Firebase (Spark) |
|---|---|---|---|
| Cost | Free plan | Free plan | Free plan, no payment method needed |
| Free limits | Worker: 100,000 requests/day, 10 ms CPU each. D1: 5M rows read/day, 100,000 rows written/day, 500 MB per database | 500 MB database, 5 GB egress/month, 500,000 function calls, 200 live connections | Firestore: 1 GiB, 50,000 reads/day, 20,000 writes/day, 10 GiB egress/month |
| When idle or over the limit | Requests fail until the daily reset | **Project pauses after 7 days of low activity** (restorable for 1 year) | Requests fail until the quota resets |
| Account the owner creates | Cloudflare | Supabase | Google + a Firebase project |
| Server code on the free plan | Yes | Yes (Edge Functions) | **No** (Cloud Functions needs the paid Blaze plan) |
| How abuse is blocked | Our code in the Worker checks every request; the database is not reachable from the browser | Row Level Security rules in the database, plus Edge Functions | Security Rules only, plus App Check |
| Bot check | Turnstile (free, up to 20 widgets) | Turnstile or hCaptcha | App Check |

**Recommendation: Cloudflare Worker + D1.** The browser never talks to the
database, so all rules live in one place we control. A quiet personal site
would keep tripping Supabase's inactivity pause. Firebase's free plan has no
server code, which makes rate limits and moderation awkward. D1 also has 7 days
of point-in-time recovery on the free plan, which helps after vandalism.

Also considered and rejected: storing drawings in the GitHub repo or Issues
(needs a secret token in the page, or a GitHub login from every visitor), and
public "JSON bin" services (the key would be in the page, so anyone could wipe
the board).

Sources:
[Workers limits](https://developers.cloudflare.com/workers/platform/limits/),
[D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/),
[D1 limits](https://developers.cloudflare.com/d1/platform/limits/),
[Turnstile plans](https://developers.cloudflare.com/turnstile/plans/),
[Supabase pricing](https://supabase.com/pricing),
[Supabase pausing](https://supabase.com/docs/guides/platform/free-project-pausing),
[Firebase pricing](https://firebase.google.com/pricing).

**Not confirmed**
- Whether Cloudflare or Supabase ask for a payment card at sign-up.
- Whether the Workers rate limiting binding is included in the free plan.
- Whether a little-used Worker is ever paused (no such rule turned up, but it
  was not ruled out in the docs either).
- Whether validating a large drawing fits in 10 ms of CPU. Measure in stage 3.

## Moderation and abuse

Anyone on the internet can draw anything, including rude words and pictures, on
a page with the owner's name on it. Moderation is built **before** visitors can
write.

- **Approval first (suggested default).** New drawings are `pending` and only
  their author sees them until the owner approves.
- **Owner removal.** A small admin page: approve, hide, delete, block sender.
  It asks for an admin secret, stored as a Worker secret and typed in by the
  owner. It is never written into the site or the repository.
- **Report button.** Saves a report; after 3 reports from different senders the
  drawing is hidden until the owner looks.
- **Rate limits** (starting values): 1 submission a minute and 5 a day per
  sender; 200 a day for the whole site; stop accepting when 100 are pending.
  The Cloudflare rate limiting binding is approximate and counted per location,
  so the daily caps are counted in the database. People on one school or office
  network share an address, so they share a limit.
- **Bot check.** Turnstile, verified by the Worker (required: the widget alone
  protects nothing). Tokens last 5 minutes and are single use.
- **Input checks.** Accept only vector strokes: known tool and colour names,
  width in range, coordinates inside the board, at most 200 strokes and 100 KB
  per drawing. No text fields and no images, so nothing to inject.
- **Kill switch.** One setting turns the room read-only.
- **CORS** allows only the site's address. It stops other websites, not
  scripts, so it is not counted as protection by itself.
- **Privacy.** "Sender" means a salted hash of the IP address, deleted after
  7 days (blocked senders are kept). The room says so next to the submit button.

## Stages

### 1. Drawing board on one device (built)
Pointer input for mouse, touch and pen; smooth strokes; 5 colours, 3 sizes,
eraser, undo (also undoes Clear, until you draw again or reload), clear.
Strokes are vector data on a 1000 × 1000 board, saved through a storage adapter
in `localStorage`. The room says drawings stay on this device.

**Done when:** on the demo page you can draw with mouse and finger, reload and
still see the drawing, and it fits a 375 px wide phone.

### 2. Room on the site
Load `room.css` and `room.js`, add a room to the grid and call
`window.Rooms.whiteboard.mount(element)`. Call `pause()` / `resume()` when
leaving and entering, if the site has that hook.

**Done when:** the room is reachable by arrows, swipe and minimap; drawing never
changes rooms; checked on a real phone, including iOS Safari.

### 3. Backend, owner only
Owner creates the Cloudflare account. Worker + D1 with a `drawings` table (id,
strokes, status, created, sender hash), a public "read approved drawings" call,
and admin calls behind the secret. The room shows approved drawings under your
own, each on its own layer so one drawing's eraser cannot erase another.

**Done when:** a drawing added by the owner shows on two devices; the owner can
hide and delete it; admin calls without the secret are refused; if the backend
is down, local drawing still works.

### 4. Visitors can submit
**Add to the board** button, Turnstile, input checks, rate limits, `pending`
status, admin approval list, updated wording in the room (what is shared and
what is stored).

**Done when:** a visitor's drawing appears for others only after approval;
oversized, malformed, token-less and too-frequent requests are refused (with
tests); the page and repository contain no secrets.

### 5. Reports and upkeep
Report button, auto-hide, block sender, kill switch, export/backup, archive a
full wall.

**Done when:** reports hide a drawing; a blocked sender is refused; a backup has
been restored once as a test.

### 6. Extras
Pick from the later ideas above.

**Done when:** decided per idea.

## How the code is set up for this

- `createLocalStorageAdapter` has `load()`, `add(strokes)`, `remove(ids)`, all
  async, and handles only **your own** strokes. Sharing keeps it for the draft
  and adds two calls: read the approved board and submit a drawing.
- `sanitize()` is the client-side version of the stroke check; the Worker needs
  the same rules.
- Colours are stored as names (`ink`, `teal`, …), so the server can allow-list
  them and the theme can change.

## Open questions for the owner

1. Approve drawings before they show (suggested), or show at once and remove
   afterwards?
2. One wall, a gallery of tiles, or a wall archived in pages (suggested)?
3. Happy to create a Cloudflare account for this?
4. Should visitors be able to add initials or a name? It adds text to moderate.
5. Is a square board right, or should it be wider on desktop (which would look
   smaller on phones)?
6. How will you hear about pending drawings: checking the admin page, or an
   email or other notification?
7. Should a visitor be able to remove their own drawing after submitting it?
