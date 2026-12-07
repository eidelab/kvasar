# Kvasar

**See the whole planet. Every six hours.**
A landing page for a fictional earth-observation company, built from 64,000 particles in raw WebGL.

**Live:** https://kvasar.vercel.app · **Case study:** https://jonaseide.com/case/kvasar/

![Kvasar](public/og.jpg)

## What it does
One point cloud tells the whole story in a single scroll, with no cuts between sections:

1. **Orbit.** The dust swirls in to a globe with real coastlines and 48 satellites on six orbits.
2. **Zoom.** Click or tap anywhere on the globe and it turns and flies in on that point.
3. **Ground.** The same particles settle into rolling terrain, assigned by where each one sits on screen, so the planet unfolds instead of exploding.
4. **Change.** The ground lights up where something has changed since the last pass.

## How it is built
- Plain WebGL and JavaScript, no framework and no build step (`public/main.js`, about 450 lines).
- Every particle has two homes, a spot on the globe and a cell in the terrain, and a uniform blends between them as you scroll.
- Land comes from a 1-bit, 1024 × 512 mask of Natural Earth (public domain), sampled per particle so coasts read brightest.
- Picking: the pointer is unprojected into a ray and intersected with the globe using the same numbers the shader used that frame.
- Phones draw 26,000 particles. Reduced motion stops the spin and intro but keeps the scroll story.

The design notes, version by version, are in [`brief.md`](brief.md).

## Run it
```bash
npx http-server public -p 4570 -c-1
```

---
Kvasar is a fictional company, a design concept by [Jonas Eide](https://jonaseide.com). Land data: Natural Earth.
