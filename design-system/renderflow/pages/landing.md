# RenderFlow — Landing Page Definition

> **Project:** RenderFlow
> **Route:** `/` (public, no application shell)
> **Owner:** `apps/web`
> **Design source:** **Ember & Ink** (`DESIGN.md`), adapted to the product's real
> capabilities and the repository's honesty rules.
> **Master:** `DESIGN.md` (the generated `MASTER.md` is historical).

---

## 1. Objective

Turn a first-time visitor into a registered account.

| Priority  | Action               | Destination     | Notes                                       |
| --------- | -------------------- | --------------- | ------------------------------------------- |
| Primary   | **Start free**       | `/register`     | Repeated in the header, hero and final CTA. |
| Secondary | **Sign in**          | `/login`        | Header and footer.                          |
| Tertiary  | **See how it works** | `/how-it-works` | Standalone workflow page.                   |

The page must be useful with JavaScript disabled and must not require an account
to read.

## 2. Audience and message

**Audience:** solo founders and small marketing teams who have a brand and a goal
but no time to produce a month of content by hand.

**Message hierarchy**

1. **H1 — A month of marketing. Made in an afternoon.**
2. Explain how a brief becomes editable posts that the user approves.
3. Show one sample campaign as three original illustrated posters.
4. Link to the workflow, pricing and common questions on separate pages.

**Honesty constraints**

- No invented customer logos, testimonials, ratings or performance numbers.
- The preview is labelled as sample data.
- Do not claim live publishing to a specific network. Real adapters are
  provider-dependent and mock providers are the default in this repository.
- Do not print a credit amount or price. Both come from server configuration
  (`SIGNUP_BONUS_CREDITS`, `pricing_rules`); the page says "free credits" and
  "priced per asset".

## 3. Page structure and layout

The public pages share a light header and grouped footer. At 850px and below
the navigation moves below the account links and each section heading sits
above its content.

- Centre the headline and actions. Use Geist for the first line and italic
  Georgia for the second. Reserve ember for emphasis and ink for primary actions.
- Fan the three posters across the hero. The weekly preview uses a row of native radio controls to switch days. Show one landscape illustration, caption and publishing time at a time. Respect reduced motion for both the posters and the preview.
  Link to `/examples` for the brief, captions and posting plan.
- Use an ordered list on `/how-it-works` and native disclosures on `/faq`.
  All public navigation links open routes with their own canonical URLs.
- Account screens share a centred form, theme control and legal links. Sign-in
  and registration include a password visibility button.
- Keep the palette scoped to `.landing`. The contrast checks in
  `landing.spec.tsx` read the colour tokens directly from the CSS module.

## 4. Accessibility

- One `<h1>`; sections use `<h2>`/`<h3>` in order.
- Landmarks: `<header>`, `<main id="main">`, `<footer>`; the existing skip link
  targets `#main`.
- The product preview is a single `role="img"` with a descriptive
  `aria-label`; every decorative layer inside is `aria-hidden`.
- Icons are inline SVG with `aria-hidden="true"`; no emoji as icons.
- Focus ring: `2px solid var(--lp-accent)` with `2px` offset; never removed.
- Link text is descriptive; no “click here”.
- Text reflows at `375px` and at `200%` zoom; no fixed heights on copy blocks.
- FAQ summaries are keyboard-operable by default.

## 5. Implementation map

| Piece                    | File                                              |
| ------------------------ | ------------------------------------------------- |
| Route + metadata + fonts | `apps/web/src/app/page.tsx`                       |
| Sample posters           | `apps/web/src/app/campaign.tsx`                   |
| Page markup              | `apps/web/src/app/landing.tsx`                    |
| Styles                   | `apps/web/src/app/landing.module.css`             |
| Tests                    | `apps/web/src/app/landing.spec.tsx`               |
| Shell bypass             | `apps/web/src/components/shell.tsx` (`/` is bare) |

## 6. Acceptance criteria

- [ ] `GET /` returns `200` without a session and renders no application sidebar.
- [ ] `Start free` links to `/register`; `Sign in` links to `/login`; navigation
      links open standalone pages.
- [ ] The page works with JavaScript disabled (server-rendered, native FAQ).
- [ ] No fake logos, testimonials, ratings or customer metrics.
- [ ] No hardcoded credit amount or price.
- [ ] jsdom test covers headings, CTA destinations, FAQ semantics and preview
      labelling.
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build` pass.
- [ ] Check narrow and wide viewports for clipping and horizontal overflow.

## Poster motion

The server renders all three SVG posters. On hover-capable screens at least
900px wide, the gallery loads Three.js and GSAP near the viewport. Curved
paper meshes use the same SVGs as textures. Pointer movement animates the
closest poster, and rendering pauses when the animation settles. Keep the
SVG layout visible for reduced motion, touch screens and unavailable WebGL.
