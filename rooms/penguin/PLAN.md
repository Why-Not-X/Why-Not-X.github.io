# Penguin terrarium

A room on the site with a small pet penguin living in a glass terrarium.

## Directions considered

| Direction | Idea | For | Against |
|---|---|---|---|
| A. Pocket pet | Hunger and mood bars, feed and play, grows over time | Familiar, clear goals | Rewards daily return visits, which most visitors to a personal site won't make; easy to turn into guilt |
| B. Living diorama | A little world that is nice to watch; care is a light bonus | Charming within seconds; nothing to learn | Less reason to come back |
| C. One shared penguin | Every visitor feeds the same penguin | Social, memorable | Needs a server or third-party service; abuse handling; not possible on a static site alone |
| D. Site guide | The penguin wanders between rooms and points things out | Ties into the whole site | Touches every room; can get in the way of the content |
| E. Decorator | Visitors arrange rocks, plants and toys | Creative, personal | Fiddly on a phone; weak without lots of items |

## Pick

**B, with a thin layer of A.** Most visitors will spend a minute here, so the
penguin has to be delightful immediately. Saved hunger and mood reward the
people who return, without punishing anyone who doesn't. D and E can be added
later as small features; C is left as a question below.

## Ground rules

- The penguin never dies, gets sick or looks miserable. Hunger and sadness have a
  ceiling, and the worst it gets is "hungry and hoping for company".
- Static files only: no build step, no accounts, no external art or services.
- Works with touch, mouse and keyboard on a 375px-wide phone.
- Respects `prefers-reduced-motion`. Nothing animates while the room is paused.

## Stages

1. **A penguin to look after** (built)
   Drawn on a canvas; idles, wanders, can be fed and petted; hunger and mood
   saved in the browser.
   *Done when:* the demo page (`index.html` here) lets you feed and pet it with
   mouse and touch, the state survives a reload, and it still works with storage
   blocked.

2. **Move in to the site**
   Add the room to the grid, mount it on first visit, pause it when you leave.
   *Done when:* the room is reachable by swipe, arrows and minimap; swiping on
   the terrarium does not change rooms; no frames are drawn while another room is
   showing; classic view also shows it.

3. **Personality**
   A name; napping; belly-sliding; a dip in the pond; eyes that follow the
   pointer; a few rare animations.
   *Done when:* a minute of watching shows at least four different behaviours,
   each with a still version for reduced motion.

4. **A living terrarium**
   Day and night from the visitor's clock, changing weather, seasonal touches.
   *Done when:* the scene visibly differs between morning and night, the penguin
   sleeps at night but can be woken kindly, and text stays readable in every
   variation.

5. **Keepsakes**
   Now and then the penguin finds a pebble or a trinket and puts it on a shelf.
   *Done when:* there are at least eight items, found over several visits, kept
   between visits, with nothing lost by staying away.

## Wiring it into the site (stage 2 notes)

- `room.js` registers `window.Rooms.penguin` with `mount(el)`, `pause()` and
  `resume()`. Load `room.css` and `room.js`, add a `.room` with a free
  `data-x`/`data-y`, and call `mount` with an element inside it.
- The grid script does not currently announce room changes, so it needs a small
  hook that calls `resume()` on entering this room and `pause()` on leaving.
- The terrarium has `data-noswipe`, which covers touch and mouse drags. A
  trackpad swipe over it will still change rooms.

## Open questions

1. What is the penguin called?
2. Where on the grid should the room go?
3. Should the hunger and mood bars stay visible, or should the penguin just show
   how it feels?
4. Is a shared penguin (direction C) worth adding an outside service for?
5. Should there be sound? The default here is none.
