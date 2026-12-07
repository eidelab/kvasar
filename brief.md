# Kvasar

> **See the whole planet. Every six hours.**
> A fictional earth observation company (a constellation of small satellites). Style study 3 of 3 (particles), from the "trending web textures" reel.

*Kvasar is a fictional company, a design concept by Eide Studio.*

## The look
Black space and white dust. The hero is a globe made of 64 000 particles (land dense and bright, sea sparse) with satellites on six orbits. Scroll into "Imagery" and the dust leaves the globe and settles into rolling terrain: orbit to ground. The pointer pushes dust aside. *Sora* extra-light for display, *DM Mono* for labels.

**Why it fits:** the company turns a whole planet into points of data. The particles are literally that.

## Build (v1, 2026-11-24)
Static site in `public/`, no build step. `npx http-server public -p 4570 -c-1` → http://localhost:4570
- `main.js`: one WebGL point cloud with additive blending. Each particle has a globe position and a terrain position; `uMorph` (from scroll through `#ground`, which is pinned for 260svh) blends them with a per-particle delay. Phone uses 26 000 particles.
- The dust fades behind the numbers section so the stats carry it.
- Reduced motion: no spin or waves; the morph still follows scroll, without easing.
- Next: a map/product view, more scroll story (zoom in on one place, before/after).
- Purpose: a portfolio showpiece for Eide Studio. The company is only a frame for the interaction, so the copy stays placeless: no Tromsø or other Norwegian references.

## v2 (2026-11-24): real continents
- `public/land.png`: Natural Earth 1:50m land (public domain, via world-atlas@2.0.2 `land-50m.json`), rasterised to a 1024×512 1-bit equirectangular mask (~9 KB). Antimeridian rings are unwrapped so Russia/Fiji don't smear.
- `main.js` loads the mask before building particles and samples it per particle: sea (dim, thinned to 30 %), land (bright), coast (land within ~1° of sea, brightest), so coastlines read. If the image fails, it falls back to the old trig noise.
- At t = 0 Europe faces the viewer (`LON0`, 15°E). Reduced motion freezes the globe there.
- Copy fix (v2): the 4th stat was 510M km² (all of Earth incl. ocean), which contradicted "every square metre of land". Now "All land, every pass: 149M km²".

## v3 (2026-11-24): scroll zoom
`#ground` is now 380svh and has three steps: 01 Orbit → 02 Zoom → 03 Ground.
- **Zoom** (scroll 6–46 %): spin and tilt ease onto a fixed point (the Italian peninsula, 42°N 13°E: a coastline people read at a glance, not a "story" place), and the globe flies at the camera and moves to the centre. The spin lap is locked while unzoomed so the target never jumps a full turn. The far side is hidden while zoomed (otherwise its dense dust shows through the thin near side).
- **Ground** (50–86 %): each particle's terrain cell is chosen by where it sits on screen at full zoom (sorted into rows by y, then by x), so the surface unfolds into terrain instead of scattering.
- Fixes on the way: `gl_Position.z` was −1, which near-clipped anything closer than 1 unit (the zoomed globe's whole front). It's now 0. Point size is capped up close.
- Phone: the globe slides below the copy as `#ground` scrolls in (`uDrop`), and a black gradient sits behind the copy.
- Sharp coast up close: 18 000 extra particles (10 000 on phones) sit in a 40° cap around the target, sea thinned harder (15 %). They carry a negative brightness as a flag and only fade in from 35 % zoom, so the unzoomed globe looks the same. On phones they are drawn at 55 % brightness, because the bigger dots otherwise burn out to a white blob. Italy, Iberia, the Mediterranean and the Black Sea now read on both desktop and phone.

## v4 (2026-11-25): polish + intro
- **Intro:** for the first ~2 s the dust starts spread wide and swirls in to the globe (`uIntro`, staggered per particle), while the hero copy rises in line by line. Reduced motion skips both.
- **Scroll steps in HTML:** all three steps sit in `index.html` (readable without JS and by screen readers). `main.js` only toggles `.is-on`. The old step fades out fast and the new one waits 0.2 s, so two headlines never overlap.
- **Fixes:** `--fg-3` raised from .36 to .52 alpha (small labels now ≥ 4.5:1). Stat values don't wrap ("149 M km²" broke on phones) and line up when a label wraps. Dead `#` links now go to `#access` (the closing block). The last button is "Back to orbit ↑" (to `#top`).
- **Sharing:** `favicon.svg` (the mark) and `og.jpg` (1200×630, the live globe plus headline, ~95 KB) with og/twitter meta. **Make `og:image` an absolute URL when the site is deployed**, or LinkedIn/Slack won't load it.

## v5 (2026-11-25): click to zoom
"Pick any point" is now literally true. Click (or tap) the globe and that spot becomes the zoom target.
- **Picking:** `unproject()` turns the pointer into a ray and intersects it with the globe, using the same numbers the shader used that frame (`view`: spin, tilt, zoom, shift, lift). `project()` does the reverse for the pin. Only while the globe is a globe: after the intro, before the terrain morph, not behind the stats. Clicks on copy, links and nav are ignored.
- **After a pick:** from the hero or step 01 the page smooth-scrolls to full zoom (instant with reduced motion). From step 02 the globe just turns to the new point. Spin and tilt ease after the target, and the longitude is unwrapped so it always takes the short way round.
- **Rebuild:** the 18 000-particle cap (`place()`) and the terrain layout (`layTerrain()`) are rebuilt for the new target and uploaded with `bufferSubData`. While zoomed, the cap fades out, moves and fades back in (`uCap`), so nothing pops.
- **UI:** a pin with a ping ring and DM Mono coordinates marks the target (the label flips left near the right edge). On desktop, a coordinate readout follows the pointer over the globe and the cursor is a crosshair. The hero hint reads "Click/Tap the globe to pick a point" (top-left on phones). Both have a dark backing so they read on bright land.
- Default target is still Italy until someone clicks.

## v6 (2026-11-25): moving satellites
- 48 satellites, eight on each of the six orbits (the number in the copy is now literally on screen). Each is a bright head plus a fading trail (24 points, 16 on phones), so 1 152 extra particles after the cap.
- Satellite particles are flagged with `aR.y ≥ 5` (brightness = aR.y − 5). `aSphere` holds (orbit, start angle, place in trail) and the shader puts them on the same rings as the orbit dust (`orbit()`), moving at about one lap a minute. The rings turn with the globe, like the rest of the dust.
- Without a depth buffer, a satellite behind the globe's disc is hidden by a screen-space test. Satellites fade out as the globe zooms past them and never join the terrain.
- Phones get dimmer, smaller heads (1.9 vs 3.4), because the bigger phone dots otherwise turn them into blobs.
- `og.jpg` retaken with the satellites in it.

## v7 (2026-11-25): the ending, "04 · Change"
The closing block is now its own full-height section (`#access`, step 04). The dust dims behind the stats as before, then comes back at full strength for the ending.
- **Change spots:** four patches of terrain light up in a signal colour (`--signal`, #ff6a3d, the only colour on the page, and it only ever means "this changed"). Each has a soft core, a scan ring running outwards (`fract(uTime)`), a slight raise and bigger dots. They switch on one after another as `#access` scrolls in (`uChange` plus a per-spot delay). Spots are uniforms (`uBlob[4]`: plane x, z, radius, delay).
- **Labels:** DM Mono flags with a signal-coloured square ("Flooding · +14 ha", "New construction · 2.1 ha", "Clear-cut · 6.3 ha", "Landslide · 0.8 ha") ride on the spots. `groundPx()` mirrors the shader's terrain height and projection. On phones the spots sit lower and wider apart, the labels are just the name, and they're clamped on screen.
- Copy: "Forests, ice, harbours, harvests. If it changes, we've already seen it." + "Every pass is compared with the one before…" + "Back to orbit ↑". The stats section now ends at the numbers.
- Why: the page's promise is change detection, and now the last thing you see is the product doing it, not a generic CTA row.

## v8 (2026-11-25): responsive pass, semantics, live
- **Live:** https://kvasar.vercel.app (Vercel project `kvasar`, team `eidevisuals`). Deploy from `public/`: `npx vercel deploy --prod --yes --scope eidevisuals`. `.vercelignore` keeps `.env*` out (`vercel link` writes an OIDC token to `.env.local`; it was deleted).
- **Portfolio:** card `kvasar` (first in Works) in `../Eide Studio : Website/index.html`, thumbnail `work/kvasar.jpg` (2400×1500 from `_tools/shoot.mjs` at 1440×900 2x). The portfolio was deployed with it (by the session that added Meniscus right after).
- **Responsive** (checked at 320×568, 375×812, 768×1024, 812×375, 1024×768, 1440×900, 1920×1080, 2560×1440):
  - Portrait screens (phones and tablets): `fitHero()` sizes and places the hero globe between the nav and the hero copy (`uKHero`, `uLift0`), and it grows to full size as `#ground` scrolls in. Portrait tablets no longer push the globe right, and they get the copy scrim.
  - Landscape: copy widths capped so they stay off the globe. Very wide screens push the globe further right.
  - Short landscape (phones sideways): the hero copy flows from the top, with tighter type and padding.
  - Change flags hide if they would cover the copy. Dot size scales with screen height (big monitors).
- **Semantics:** skip link, `main#main`, hero labelled by the h1 (`#top` moved to the hero section), `color-scheme: dark`, `em` → span in the h1, units as `abbr` with titles, `canonical`/`og:url`/absolute `og:image`. Headings: one h1, then h2 for each step, stats (sr-only) and the ending.
- Known gap: picking a point on the globe is pointer-only (no keyboard equivalent). The scroll story works without it.

## Case study (2026-12-06)
- Live: https://eide-studio.vercel.app/case/kvasar/ (file `../Eide Studio : Website/case/kvasar/index.html`, media in `case/kvasar/media/`). The Kvasar card in Works has a «Case study» button (`data-case`).
- Short and visual: brief, «One cloud, four jobs», «The planet, not a planet» (before/after: noise vs Natural Earth), «Make the copy true» (click-to-pick), «One colour, one meaning», «Every screen» (phones + three facts), «What I would do next». 19 s scroll video from the live site.
- Credits line: Natural Earth only (Jonas chose to leave out the Claude Code mention).
