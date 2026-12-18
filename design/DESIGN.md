# Card Compare design system, after Revolut's look

**Reference:**
- Pages: https://www.revolut.com/en-IN/ (India home).
- Capture: Firecrawl branding and markdown capture, plus a live look in Chrome at 1568×764. Checked 18 Dec 2026, desktop only.
- What was looked at: the hero, the "Elevate your spend" card section, the UPI section and "Take total control of your money".

**Scope:** this borrows how Revolut's page *works visually*: scale, rhythm, contrast and the pill shape. It doesn't copy Revolut's brand. There's no Revolut logo, product names, photos, card art or copy. Card Compare keeps its own name, accent colour and words.

## 1. What makes it feel premium (observed)
1. **Huge, tight headlines.**
   - H1: 136px, weight 500, line-height 1.0, letter-spacing −2.72px (−0.02em).
   - H2: 80px, weight 500, line-height 1.0, letter-spacing −0.8px.
   - Measured with computed styles.
2. **Few colours, strong contrast.**
   - Near-black #1F1F1F for text and primary buttons.
   - Off-white #F7F7F7 page background, from the branding capture.
   - Sections alternate between light and dark, e.g. "Elevate your spend" sits on near-black and the UPI section on a dark slate gradient. This is from the screenshots.
3. **Pill buttons everywhere.**
   - Radius 9999px, padding 14px 32px, 20px/28px, weight 500 (computed).
   - Primary: #1F1F1F background with white text.
   - On dark sections: white background with black text.
   - Ghost: 10% white fill with a 2px white border.
4. **Tabs as pills.** The selected one is a solid white pill; the others are outlined (the Physical / Multi-currency / Virtual tabs).
5. **The product as the hero visual.** Big, tilted, glossy cards, and a phone with a floating balance card ("₹6,012") plus a transaction chip ("Shopping −₹2,800").
6. **Large lead paragraph:** 24px/32px, weight 500.
7. **Generous space.** Sections are about a full screen tall, and content sits in a centred column about 1170px wide. Both are estimated from screenshots.
8. **Rounded media:** images have a radius of about 23px (computed on one image).

## 2. Tokens for Card Compare (proposed implementation)
| Token | Value | Source |
|---|---|---|
| `--ink` | #1F1F1F | observed |
| `--bg` | #F7F7F7 | observed |
| `--surface` | #FFFFFF | observed (cards on light) |
| `--dark` | #111214 | estimate (dark sections) |
| `--dark-2` | linear-gradient(180deg,#5C6270,#1E1F23) | estimate (UPI section) |
| `--muted` | #6B6F76 | proposed |
| `--accent` | #5B5BF7 (Card Compare's own indigo) | proposed, not Revolut's |
| `--accent-grad` | linear-gradient(135deg,#7C5CFF,#3D7BFF 60%,#00C2A8) | proposed, for card visuals only |
| `--good` | #0E9F6E, `--warn` #B45309 on #FFF4E5 | proposed; the warnings keep their meaning |
| Radius | pills 9999px; cards 24px; table 20px | observed + proposed |
| Heading font | "Inter Tight", 500, tracking −0.02em | stand-in: Revolut uses Aeonik Pro, which is licensed |
| Body font | Inter 16/24; lead 22/32 weight 500 | observed: Inter |
| Scale | H1 clamp(48px, 8vw, 112px) · H2 clamp(36px, 5vw, 72px) · H3 24px | adapted from the observed 136/80/24 |
| Spacing | base 4px; section padding 96–128px | base observed; padding estimated |

## 3. Components, mapped onto Card Compare
- **Header:** transparent bar, wordmark on the left, text links, and a pill "Talk to Aparna" button on the right.
- **Hero / two doors:** a giant tight headline and a 22px lead. The two choices are large pill tabs or big rounded cards with a dark/light contrast.
- **Card visuals:** CSS-only "card" tiles with a glossy gradient, chip and slight tilt, using our gradient and no bank names. They're used as decoration, never to imitate a bank's card.
- **Comparison table:** a white 20px-radius surface on the off-white page with a sticky header row.
  - Best values get a soft green tint.
  - "Rewards worth" uses big numbers in the Revolut balance style, e.g. "₹1 per ₹100".
- **Chips and filters:** pills; the selected one is solid ink, the others outlined.
- **Chat panel:** white, 24px radius, soft shadow. User bubbles are ink pills; Aparna's bubbles are #F1F1F3.
- **Dark band:** "Help me choose" sits on a near-black section with white pill buttons, echoing "Elevate your spend".

## 4. Not copied, on purpose
- No logo, wordmark, photography, card art or wording from Revolut.
- No Aeonik Pro, since it's licensed.
- The bank-neutral notice and the "could not confirm" warnings stay clearly visible.

## 5. Unresolved
- Mobile layout, hover states and animation weren't inspected; only a desktop viewport was.
- The full-page Firecrawl screenshot rendered mostly blank, because sections load lazily, so it was replaced with live browser screenshots.
- Section paddings and the container width are visual estimates, not measured CSS.
