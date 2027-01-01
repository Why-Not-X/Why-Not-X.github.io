# Mailbox room: plan

A room where a visitor writes a letter, folds it into an envelope and drops it in a
mailbox, and the letter reaches the site owner.

## Brainstorm

**Core loop:** write on lined paper → fold in three → slide into envelope → seal →
drag (or tap, or press a button) into the mailbox → flag goes up.

Ideas for later, none committed:

- Pick a stamp, wax seal or paper colour
- Save the draft in the browser so a reload doesn't lose it
- Postmark with today's date on the envelope
- Soft paper and mailbox sounds, off by default
- Postcard mode with a small doodle canvas
- Prompts for people who freeze at a blank page ("I found your site through…")

Set aside: a public wall of letters. It needs moderation and storage, and changes a
private letter into a public post.

## Rules the room follows

- It never says a letter was sent unless a delivery service answered that it accepted it.
- Visitor text is shown as text only, never as HTML.
- Keyboard, mouse and touch all work; it fits a 375px phone; reduced motion skips the animation.
- No keys or secrets in this folder. It is published with the site.

## Stages

### 1. The mailbox itself (built)

Writing, folding, sealing and posting. No delivery: the room offers "open in my email
app" (a prefilled `mailto:` link) and "copy the letter".

**Done when:** a visitor can write, fold and post by keyboard, mouse or touch; nothing
claims the letter was sent; the email link carries the whole letter.
**Still unchecked:** a real phone, Safari and Firefox, a screen reader, and a real mail
app opening the link. Testing so far was headless Chrome with emulated touch.

### 2. Put it on the map

Add the room to the site's grid. Free spots next to existing rooms: (1,1), (-1,1),
(1,-1) and (-1,-1).

**Done when:**
- it is reachable by arrows, swipe and minimap
- leaving and returning calls `pause()` / `resume()` and keeps the draft
- classic view shows it, including the left margin other sections get on wide screens
  for the timeline sidebar

### 3. Real delivery

Choose a service (below), set `CONFIG.endpoint` in `room.js`, and match the field names
to the service (subject line, honeypot). Add a short line by the button saying who
carries the letter and what is kept.

**Done when:**
- the owner sends a test letter from the live site and it arrives
- replying to it reaches the sender's address when one was given
- with the network off, the room says it couldn't confirm and offers email instead
- the privacy line is visible before the visitor posts

The sending code is already written: it POSTs form data and reports "sent" only on a
successful JSON reply. It has only run against a stand-in, never a real service.

### 4. Spam hardening, only if spam shows up

The hidden honeypot field stops simple bots that fill in the page. Bots that post
straight to the service skip the page entirely, so only the service can stop them.

**Done when:** the service's filtering, domain restriction or CAPTCHA is on, and a real
letter still gets through.

### 5. Polish

Items from the brainstorm, one at a time.

**Done when:** each item works under the rules above.

## Delivery options

Researched January 2027. "Read" means the provider's own page was opened. "Search"
means the figure came from search-result summaries and should be rechecked.

| Option | Free allowance | Spam protection | Owner signs up for | What is held about visitors | Source |
|---|---|---|---|---|---|
| **Formspree** | 50 letters/month | basic filtering, reCAPTCHA, domain restriction | account and one form | letter kept until deleted (free dashboard shows 30 days); IP address | Read: [plans](https://formspree.io/plans), [privacy](https://formspree.io/legal/privacy-policy) |
| **Web3Forms** | 250/month | hCaptcha, honeypot | access key tied to an email | letter kept up to 3 years by default, adjustable; IP address; IP and email go to CleanTalk and Akismet | Search: [pricing](https://web3forms.com/pricing), [privacy](https://web3forms.com/privacy) |
| **Basin** | 50/month | basic filtering | account and one form | 30-day retention; other details not checked | Read: [pricing](https://usebasin.com/pricing) |
| **FormSubmit** | advertised unlimited | `_honey` field, reCAPTCHA | no account; confirm by email | 30-day archive; privacy policy not read | Search: [docs](https://formsubmit.co/documentation) |
| **Google Apps Script** (own script) | 100 email recipients/day | only what you write | existing Google account, deploy a web app | stays in the owner's Google account | Read: [quotas](https://developers.google.com/apps-script/guides/services/quotas) |
| **Cloudflare Worker** (own code) | 100,000 requests/day; mail to your own verified address free | Turnstile, plus what you write | Cloudflare account **and a domain** | only what you log | Search: [email pricing](https://developers.cloudflare.com/email-service/platform/pricing/) |

Not verified:

- Web3Forms: the site refused automated reading, and summaries disagree on whether free
  history is 30 days or 3 years.
- Formspree: whether its reCAPTCHA has to be turned off (or given your own key) for
  posting from JavaScript, and whether the honeypot is available on the free plan.
- Apps Script: whether a browser on another site can read its reply. Without that the
  room could not honestly say "sent".

### Recommendation

**Formspree.** Its endpoint is a single URL, which is what `CONFIG.endpoint` expects, and
50 letters a month is plenty for a personal site. Web3Forms allows more but needs an
access key added to the request, and shares visitor details with spam-checking companies.
Staying with the email link only is also a fair choice: no sign-up and no third party.

## Open questions for the owner

1. Automatic delivery, or is "open in my email app" enough?
2. If automatic: which service, and which inbox should letters go to?
3. Where on the grid, and is "Mailbox / Write me a letter" the wording you want?
4. Name and reply address are optional now. Should either be required?
5. Is 1,500 characters the right length limit?
