# Ball Drop — plan

A digital Rube Goldberg room: press one button, watch a chain reaction.

## Directions considered

| | Idea | For | Against |
|---|---|---|---|
| A | **One fixed marble machine**: ramps, pegs, spinner, bell, dominoes | Always works, readable on a phone, quick to finish | Little replay once you have seen it |
| B | **Story machine**: each trigger stands for a real milestone | Makes it an "about me" room, not just a toy | Needs the owner to pick the milestones |
| C | **Build your own**: visitors place ramps and pegs | Lots of replay | Fiddly on a 375px screen; many runs will fail |
| D | **Cross-room chain**: the ball leaves this room and rolls through the others | Most surprising | Touches every room and the grid camera |
| E | **Pachinko menu**: the bin the ball lands in opens that room | Playful navigation | Random navigation gets annoying fast |

**Pick: A first, then B on top of it.** A gives a finished, reliable thing to play
with. B is the part that says something about the site's owner, and it only needs
labels and captions on triggers that already exist. A small slice of C can come
later; D and E are stretch ideas.

## Stages

### 1. Fixed contraption — built
Ramp, spinner, ramp, peg field, funnel and bell, bumper, dominoes, flag.
Drop and Reset buttons; tapping the machine also drops.

Done when:
- [x] One press runs start to flag and sets off all five triggers
- [x] Every run from the start position plays out the same way
- [x] Nothing animates before Drop or after `pause()`
- [x] Reduced motion shows the finished machine and a dotted path, with no animation
- [x] Fits a 375×667 screen without scrolling; swiping the margins still changes rooms
- [ ] Tried on a real phone, including iOS Safari

### 2. Tell a story
Give each trigger a short label and show a caption as it fires; end with a small
recap card with links into other rooms.

Done when: every trigger maps to an owner-approved milestone, captions are readable
at 375px, the recap is usable by keyboard and screen reader, and reduced motion
shows all captions as a list.

### 3. Juice
Optional sound (off by default), hit sparks, a longer machine with a camera that
follows the ball.

Done when: sound has a visible mute control and never plays before a tap, the
camera never loses the ball, and it stays smooth on a mid-range phone.

### 4. Let visitors tinker
Move one or two marked pieces before dropping and try to hit all triggers.

Done when: pieces drag by mouse and touch, "Restore original" always works, and a
run that gets stuck ends cleanly.

### 5. Stretch: leave the room
The ball exits the bottom and shows up in a neighbouring room.

Done when: it works in map view, is skipped in classic view and under reduced
motion, and no other room's behaviour changes.

## How it works

- `room.js` registers `window.Rooms['ball-drop'] = { title, mount(el), pause(), resume() }`.
- No libraries. A small fixed-timestep physics loop handles the one ball, so the
  machine can be tested in Node and needs nothing from a CDN. Revisit a library
  such as Matter.js only if stage 4 needs pieces that collide with each other.
- `room.css` is scoped under `.room-ball-drop` and uses the site's colour variables.
- `index.html` is a standalone demo.
- Moving any piece can change the whole run. After layout edits, re-run the
  machine from several nearby start positions and check all five triggers fire.

## Adding it to the site

1. In the main `index.html`: load `rooms/ball-drop/room.css` and `room.js`, add a
   `.room` with `data-id="ball-drop"`, `data-name="Ball Drop"` and free
   `data-x` / `data-y` coordinates, and call `mount()` on it.
2. Call `pause()` when the visitor leaves the room and `resume()` when they return.
   `js/grid.js` does not announce room changes yet, so it needs a small hook.
3. Classic view on screens 1150px and wider has a fixed timeline sidebar. Give the
   new room the same 280px left margin the other sections get.
4. `css/style.css` positions every `canvas` absolutely (for the skill tree).
   `room.css` overrides that; keep the override.

## Open questions for the site owner

1. Which milestones should the five triggers stand for, and in what order?
2. Where on the map should the room go?
3. Should there be sound at all?
4. With reduced motion on, is the still picture enough, or should there be a
   "play anyway" button?
5. Do you want visitors to rearrange pieces (stage 4), or keep it a one-button show?
