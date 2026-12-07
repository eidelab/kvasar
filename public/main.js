// Kvasar: a planet made of dust.
// One WebGL point cloud. Every particle has two homes: a spot on a globe (brighter on land,
// plus a few on satellite orbits) and a spot on a terrain grid. Scrolling through "#ground"
// morphs the globe into the terrain; the pointer pushes particles aside.

(() => {
  'use strict';
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const canvas = document.getElementById('dust');
  const gl = canvas.getContext('webgl', { antialias: false, alpha: false, premultipliedAlpha: false });
  if (!gl) { canvas.classList.add('no-gl'); return; }

  const phone = matchMedia('(max-width: 760px)').matches;
  const N = phone ? 26000 : 64000;

  // ---------------------------------------------------------------- land mask
  // land.png: Natural Earth 1:50m land, rasterised to a 1024×512 equirectangular mask.
  // If it fails to load, fall back to the old trig-noise "continents".
  const LON0 = 15 * Math.PI / 180;   // longitude facing the viewer at t = 0: Europe and Africa
  // the scroll zoom lands on this point (the Italian peninsula: a coastline anyone can read at a glance)
  const ZLAT = 42 * Math.PI / 180, ZLON = 13 * Math.PI / 180;
  const noise = (x, y, z) =>
    Math.sin(x * 3.1 + 1.3) * Math.sin(y * 2.7 - .4) * Math.cos(z * 3.3 + .8)
    + .6 * Math.sin(x * 6.3 + z * 4.1) * Math.cos(y * 5.7 + 2.1)
    + .35 * Math.sin(x * 11. - y * 9.) * Math.sin(z * 12. + 1.) > .15;
  const img = new Image();
  new Promise((ok, fail) => { img.onload = ok; img.onerror = fail; img.src = 'land.png'; }).then(() => {
    const W = img.naturalWidth, H = img.naturalHeight;
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const cx = c.getContext('2d', { willReadFrequently: true }); cx.drawImage(img, 0, 0);
    const px = cx.getImageData(0, 0, W, H).data;
    const at = (u, v) => px[(Math.min(H - 1, Math.max(0, v)) * W + ((u % W) + W) % W) * 4] > 127;
    // 0 = sea, 1 = land, 2 = coast (land within ~1° of sea), so coastlines can be drawn brighter
    return (x, y, z) => {
      const lat = Math.asin(y), lon = Math.atan2(x, z) + LON0;
      if (lat < -1.47) return 1;                         // the mask stops short of the south pole
      const u = Math.floor(((lon / (2 * Math.PI) + .5) % 1 + 1) % 1 * W);
      const v = Math.min(H - 1, Math.floor((.5 - lat / Math.PI) * H));
      if (!at(u, v)) return 0;
      return at(u + 3, v) && at(u - 3, v) && at(u, v + 3) && at(u, v - 3) ? 1 : 2;
    };
  }).catch(() => noise).then(start);

  function start(isLand) {
    // ---------------------------------------------------------------- particle homes
    // N particles make the globe and orbits. EXTRA more sit in a cap around the zoom target; they only
    // show while zoomed in (flagged by a negative brightness), so the coast stays sharp up close.
    // Clicking the globe moves the target, so the cap and the terrain layout can be rebuilt.
    const EXTRA = phone ? 10000 : 18000, T = N + EXTRA;
    // after those: the 48 satellites, eight per orbit, each a bright head with a fading trail.
    // Their position is worked out in the shader from (orbit, angle, place in trail), so they move.
    const TRAIL = phone ? 16 : 24, SATS = 48, ALL = T + SATS * TRAIL;
    const sphere = new Float32Array(ALL * 3), plane = new Float32Array(ALL * 3), rnd = new Float32Array(ALL * 2);
    const ORBITS = Math.floor(N * .06);
    const cols = Math.ceil(Math.sqrt((T * 2.6))), rows = Math.ceil(T / cols);
    const CAP = 40 * Math.PI / 180;
    // a point on the globe (lat, lon) as a unit vector in the sphere's own frame
    const unit = (lat, lon) => [Math.cos(lat) * Math.sin(lon - LON0), Math.sin(lat), Math.cos(lat) * Math.cos(lon - LON0)];
    let tg, e1, e2;                       // cap centre and two tangents
    const aimAt = (lat, lon) => {
      tg = unit(lat, lon);
      const n = Math.hypot(tg[2], tg[0]) || 1;
      e1 = [tg[2] / n, 0, -tg[0] / n];
      e2 = [tg[1] * e1[2] - tg[2] * e1[1], tg[2] * e1[0] - tg[0] * e1[2], tg[0] * e1[1] - tg[1] * e1[0]];
    };
    const pick = (cap) => {
      if (!cap) {
        const u = Math.random() * 2 - 1, th = Math.random() * Math.PI * 2, s = Math.sqrt(1 - u * u);
        return [s * Math.cos(th), u, s * Math.sin(th)];
      }
      let a;
      do a = CAP * Math.sqrt(Math.random()); while (Math.random() < (a / CAP) ** 3);   // soft edge
      const ph = Math.random() * Math.PI * 2, s = Math.sin(a), c = Math.cos(a);
      const k1 = s * Math.cos(ph), k2 = s * Math.sin(ph);
      return [0, 1, 2].map((j) => tg[j] * c + e1[j] * k1 + e2[j] * k2);
    };
    function place(i) {
      let x, y, z, b;
      if (i < ORBITS) {
        // satellites on six inclined orbits
        const o = i % 6, a = Math.random() * Math.PI * 2, r = 1.28 + o * .025;
        const inc = .35 + o * .42, node = o * 1.1;
        const px = Math.cos(a) * r, py = Math.sin(a) * r;
        x = px * Math.cos(node) - py * Math.cos(inc) * Math.sin(node);
        z = px * Math.sin(node) + py * Math.cos(inc) * Math.cos(node);
        y = py * Math.sin(inc);
        b = .35 + Math.random() * .3;
      } else {
        // uniform on the sphere; sea is thinned out and dim, land bright, coastlines brightest
        const cap = i >= N;
        let tries = 0;
        do {
          [x, y, z] = pick(cap);
          const l = +isLand(x, y, z);
          b = l === 2 ? .95 + Math.random() * .1 : l ? .62 + Math.random() * .25 : .09 + Math.random() * .1;
          if (l || Math.random() < (cap ? .15 : .3) || ++tries > 3) break;
        } while (true);
        const rr = 1 + (b > .5 ? .012 : 0) + Math.random() * .006;
        x *= rr; y *= rr; z *= rr;
        if (cap) b = -b * (phone ? .55 : 1);   // phones draw bigger dots on a small screen: keep it from burning out
      }
      sphere.set([x, y, z], i * 3);
      rnd.set([Math.random(), b], i * 2);
    }
    // terrain grid (heights are animated in the shader). Each particle gets the cell under where it
    // sits on screen once the globe has zoomed in on (lat, lon), so the surface unfolds into terrain
    // instead of scattering: sort by screen y into rows (far row first), then by screen x within each row.
    const sx = new Float32Array(T), sy = new Float32Array(T), order = Array.from({ length: T }, (_, i) => i);
    function layTerrain(lat, lon) {
      const ca = Math.cos(LON0 - lon), sa = Math.sin(LON0 - lon), ct = Math.cos(lat), st = Math.sin(lat);
      for (let i = 0; i < T; i++) {
        const x = sphere[i * 3], y = sphere[i * 3 + 1], z = sphere[i * 3 + 2];
        sx[i] = ca * x + sa * z;
        sy[i] = ct * y - st * (-sa * x + ca * z);
      }
      order.sort((a, b) => sy[b] - sy[a]);
      for (let r = 0; r * cols < T; r++) {
        const row = order.slice(r * cols, (r + 1) * cols).sort((a, b) => sx[a] - sx[b]);
        row.forEach((i, c) => plane.set([(c / cols - .5) * 5.2 + (Math.random() - .5) * .01, 0, (r / rows - .5) * 2.4], i * 3));
      }
    }
    aimAt(ZLAT, ZLON);
    for (let i = 0; i < T; i++) place(i);
    layTerrain(ZLAT, ZLON);
    for (let n = 0; n < SATS; n++) {
      const o = n % 6, j = Math.floor(n / 6);
      for (let q = 0; q < TRAIL; q++) {
        const i = T + n * TRAIL + q, t = q / (TRAIL - 1);
        sphere.set([o, j / 8 * Math.PI * 2 + o * .3, t], i * 3);
        rnd.set([Math.random(), 5 + (q === 0 ? (phone ? 1.9 : 3.4) : (phone ? 1 : 1.5) * (1 - t) ** 1.4)], i * 2);   // 5+ marks a satellite; phones draw bigger dots
      }
    }

    // ---------------------------------------------------------------- shaders
    const VERT = `
  attribute vec3 aSphere, aPlane;
  attribute vec2 aR;
  uniform float uTime, uMorph, uAspect, uDpr, uSize, uShift, uSpin, uTilt, uZoom, uDrop, uIntro, uCap, uChange, uKHero, uLift0;
  uniform vec2 uMouse;
  uniform vec4 uBlob[4];          // change spots on the terrain: x, z (plane coords), radius, delay
  varying float vA, vC;

  vec3 rotY(vec3 p, float a){ float c = cos(a), s = sin(a); return vec3(c*p.x + s*p.z, p.y, -s*p.x + c*p.z); }
  vec3 rotX(vec3 p, float a){ float c = cos(a), s = sin(a); return vec3(p.x, c*p.y - s*p.z, s*p.y + c*p.z); }
  // a point on orbit o (0-5) at angle a: the same six inclined rings the orbit dust is laid on
  vec3 orbit(float o, float a){
    float r = 1.28 + o*.025, inc = .35 + o*.42, node = o*1.1, px = cos(a)*r, py = sin(a)*r;
    return vec3(px*cos(node) - py*cos(inc)*sin(node), py*sin(inc), px*sin(node) + py*cos(inc)*cos(node));
  }

  void main(){
    // satellites (aR.y >= 5): aSphere holds (orbit, start angle, place in trail); a lap takes about a minute
    bool sat = aR.y > 4.;
    float b = sat ? aR.y - 5. : abs(aR.y);
    vec3 s = sat ? orbit(aSphere.x, aSphere.y + uTime*(.1 + aSphere.x*.008) - aSphere.z*.5) : aSphere;
    // globe: slow spin, tilted like the Earth; while zooming, spin and tilt settle on the target
    vec3 g = rotX(rotY(s, uSpin), uTilt);
    // intro: the dust starts spread wide and swirls in to the globe, a few particles at a time
    float e = 1. - pow(1. - clamp(uIntro*1.7 - aR.x*.7, 0., 1.), 3.);
    g = mix(rotY(g, 2.2)*(1.8 + aR.x*1.2), g, e);
    float depth = clamp((1.2 - g.z)/2.4, 0., 1.);                  // far side of the globe fades
    // a satellite behind the globe's disc is hidden (no depth buffer with additive dust)
    float occ = 1. - step(g.z, 0.)*smoothstep(.33, .3, length(g.xy)/(3.3 - g.z));
    g.z += uZoom*1.35;                                               // the globe flies at the camera
    // terrain: rolling ridges, seen from above at an angle
    vec3 t = aPlane;
    t.y = .16*sin(t.x*1.7 + uTime*.35)*cos(t.z*2.3 - uTime*.2)
        + .07*sin(t.x*4.3 - t.z*3.1 + uTime*.5)
        + .03*sin(t.x*11. + t.z*9.);
    // change spots: patches of terrain light up in the signal colour, each with a scan ring running out
    float ch = 0.;
    for (int i = 0; i < 4; i++) {
      vec4 B = uBlob[i];
      float dd = length(aPlane.xz - B.xy)/B.z, on = clamp(uChange*1.8 - B.w, 0., 1.);
      float core = smoothstep(1., .5, dd + (aR.x - .5)*.3);
      float ring = smoothstep(.1, 0., abs(dd - fract(uTime*.3 + B.w)))*step(dd, 1.)*.7;
      ch = max(ch, (core + ring)*on);
    }
    ch = clamp(ch, 0., 1.);
    t.y += ch*.04;
    t = rotX(t, .5) + vec3(0., -.35, .3);
    // particles leave the globe a few at a time, not all at once
    float m = smoothstep(0., 1., clamp(uMorph*1.35 - aR.x*.35, 0., 1.));
    vec3 p = mix(g, t, m);

    p.z -= 3.3;
    float f = 1.9;
    // phone: the globe sits in the upper half, above the copy
    // ...and in #ground it sits below the copy instead
    // (portrait screens, phones and tablets alike: uLift0/uKHero fit the hero globe into the space above the copy)
    float lift = uAspect < .9 ? mix(uLift0, -.32, max(uDrop, uZoom))*(1. - m) : 0.;
    float k = mix(uKHero, f*min(1., uAspect/.9), max(uDrop, uZoom));   // narrow screens: shrink to fit the width
    float shift = uShift*(1. - m)*(1. - uZoom);  // zooming pulls the globe to the centre
    vec4 pos = vec4(p.x*k/uAspect + shift*(-p.z), p.y*k + lift*(-p.z), 0., -p.z);   // z = 0: never near-clipped, even zoomed in
    // the pointer pushes dust aside
    vec2 ndc = pos.xy/pos.w;
    vec2 d = ndc - uMouse;
    d.x *= uAspect;
    float push = exp(-dot(d, d)*14.)*.12;
    ndc += normalize(d + 1e-4)*push*vec2(1./uAspect, 1.);
    pos.xy = ndc*pos.w;
    gl_Position = pos;

    // zoomed in, the near side spreads thin and the dense far side would show through: hide it
    float hide = mix(1., smoothstep(.56, .42, depth), uZoom);
    float facing = mix((1. - depth*.85)*hide, 1., m);
    // extra dust around the zoom target (negative brightness) fades in only as the globe closes in
    float show = aR.y < 0. ? smoothstep(.35, .9, uZoom)*uCap : 1.;
    gl_PointSize = uSize*uDpr*(.55 + b*.9)/max(-p.z*.36, .3);      // capped so close dust stays dust
    // satellites leave as the globe zooms past them, and never join the terrain
    float satF = sat ? occ*(1. - uZoom)*(1. - m) : 1.;
    vA = (b*facing*(.55 + .45*m) + push*3. + ch*m*.5)*show*e*satF;
    vC = ch*m;
    gl_PointSize *= 1. + vC*.6;
  }`;
    const FRAG = `
  precision mediump float;
  varying float vA, vC;
  void main(){
    vec2 c = gl_PointCoord - .5;
    float a = smoothstep(.5, .1, length(c))*vA;
    // white dust; changed ground in the signal colour (#ff6a3d, --signal in the CSS)
    gl_FragColor = vec4(mix(vec3(.96, .95, .92), vec3(1., .416, .239), vC)*a, 1.);
  }`;

    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    const prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog); gl.useProgram(prog);
    const attr = (name, data, size) => {
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
      const loc = gl.getAttribLocation(prog, name);
      gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
      return buf;
    };
    const bufSphere = attr('aSphere', sphere, 3), bufPlane = attr('aPlane', plane, 3), bufR = attr('aR', rnd, 2);
    const u = {};
    for (const n of ['uTime', 'uMorph', 'uAspect', 'uDpr', 'uSize', 'uShift', 'uSpin', 'uTilt', 'uZoom', 'uDrop', 'uIntro', 'uCap', 'uChange', 'uBlob', 'uKHero', 'uLift0', 'uMouse']) u[n] = gl.getUniformLocation(prog, n);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);   // additive: dense dust glows

    // ---------------------------------------------------------------- state
    let dpr = 1, mouse = [9, 9], target = [9, 9], morph = 0, zoom = 0, lap = 0, intro = 0;
    const TILT = .38, TAU = Math.PI * 2;
    const ease = (x) => x * x * (3 - 2 * x);
    const clamp01 = (x) => Math.min(1, Math.max(0, x));
    function size() {
      dpr = Math.min(devicePixelRatio || 1, 2);
      canvas.width = Math.round(innerWidth * dpr); canvas.height = Math.round(innerHeight * dpr);
      gl.viewport(0, 0, canvas.width, canvas.height);
    }
    addEventListener('resize', size); size();
    // portrait screens: size and place the hero globe so it sits between the nav and the hero copy,
    // whatever the phone or tablet (a 320×568 phone and a 768×1024 tablet need very different globes)
    const heroCopy = document.querySelector('.hero__copy');
    const fit = { k: 1.9, lift: .3 };
    function fitHero() {
      const h = innerHeight, aspect = innerWidth / h, kDef = 1.9 * Math.min(1, aspect / .9);
      if (aspect >= .9) { fit.k = kDef; fit.lift = 0; return; }
      const top = 96, bottom = heroCopy.offsetTop - 16;          // below nav + hint, above the copy (hero starts at 0)
      const r = Math.max(60, (bottom - top) / 2 * .8);           // leave room for the orbits
      fit.k = Math.min(kDef, 2 * r / (.318 * h));                // .318 = the globe's radius on screen per unit of k
      fit.lift = 1 - 2 * (top + (bottom - top) / 2) / h;
    }
    addEventListener('resize', fitHero); fitHero();
    document.fonts && document.fonts.ready.then(fitHero);
    addEventListener('pointermove', (e) => { target = [e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2]; });
    document.addEventListener('pointerleave', () => { target = [9, 9]; });

    // ---------------------------------------------------------------- pick a point
    // The zoom target can be moved by clicking the globe. `goal` is where the user clicked, `cur` eases
    // after it (longitude unwrapped, so it takes the short way round), and spin/tilt follow `cur`.
    const goal = [ZLAT, ZLON], cur = [ZLAT, ZLON];
    let capFade = 1, capFor = [ZLAT, ZLON];          // the dense cap is rebuilt (faded out, moved, faded in) after a pick
    // what the shader used last frame, so the pointer can be turned back into a point on the globe
    const view = { spin: 0, tilt: TILT, ez: 0, shift: 0, lift: 0, k: 1.9, aspect: 1, m: 0 };
    const rotY = (p, a) => { const c = Math.cos(a), s = Math.sin(a); return [c * p[0] + s * p[2], p[1], -s * p[0] + c * p[2]]; };
    const rotX = (p, a) => { const c = Math.cos(a), s = Math.sin(a); return [p[0], c * p[1] - s * p[2], s * p[1] + c * p[2]]; };
    // sphere point -> screen px (and whether it faces us); mirrors the vertex shader for m = 0
    function project(lat, lon) {
      const g = rotX(rotY(unit(lat, lon), view.spin), view.tilt), w = 3.3 - g[2] - view.ez * 1.35;
      const nx = g[0] * view.k / (view.aspect * w) + view.shift, ny = g[1] * view.k / w + view.lift;
      return { x: (nx + 1) / 2 * innerWidth, y: (1 - ny) / 2 * innerHeight, front: g[2] > .15 };
    }
    // screen px -> [lat, lon] on the globe, or null if the ray misses it
    function unproject(px, py) {
      const nx = px / innerWidth * 2 - 1, ny = 1 - py / innerHeight * 2;
      const d = [(nx - view.shift) * view.aspect / view.k, (ny - view.lift) / view.k, -1], cz = -3.3 + view.ez * 1.35;
      const a = d[0] * d[0] + d[1] * d[1] + 1, b = 2 * cz, c = cz * cz - 1.02, disc = b * b - 4 * a * c;
      if (disc < 0) return null;
      const t = (-b - Math.sqrt(disc)) / (2 * a), g = [t * d[0], t * d[1], t * d[2] - cz];
      const p = rotY(rotX(g, -view.tilt), -view.spin), r = Math.hypot(...p);
      return [Math.asin(p[1] / r), Math.atan2(p[0], p[2]) + LON0];
    }
    const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
    const fmt = ([lat, lon]) => {
      const la = lat * 180 / Math.PI, lo = wrap(lon) * 180 / Math.PI;
      return `${Math.abs(la).toFixed(2)}° ${la >= 0 ? 'N' : 'S'}  ${Math.abs(lo).toFixed(2)}° ${lo >= 0 ? 'E' : 'W'}`;
    };
    // ---------------------------------------------------------------- the ending: change spots
    // Four patches of terrain that "changed since the last pass". The shader colours them; these
    // labels ride along on top. Plane coords are kept inside |x| < 1.2 so phones see all four.
    // Phones get the spots spread lower and wider apart (the copy takes the top half) and shorter labels.
    const BLOBS = phone ? [
      { x: -.7, z: .05, r: .26, d: 0, text: 'Flooding' },
      { x: .55, z: .6, r: .2, d: .25, text: 'Construction' },
      { x: .7, z: -.2, r: .22, d: .5, text: 'Clear-cut' },
      { x: -.45, z: .75, r: .16, d: .75, text: 'Landslide' },
    ] : [
      { x: -.95, z: -.35, r: .3, d: 0, text: 'Flooding · +14 ha' },
      { x: .35, z: .45, r: .22, d: .25, text: 'New construction · 2.1 ha' },
      { x: 1.05, z: -.55, r: .26, d: .5, text: 'Clear-cut · 6.3 ha' },
      { x: -.2, z: .08, r: .16, d: .75, text: 'Landslide · 0.8 ha' },
    ];
    gl.uniform4fv(u.uBlob, BLOBS.flatMap((b) => [b.x, b.z, b.r, b.d]));
    const flags = BLOBS.map((b) => {
      const el = document.createElement('div');
      el.className = 'flag'; el.setAttribute('aria-hidden', 'true'); el.textContent = b.text;
      document.body.appendChild(el);
      return el;
    });
    // a spot on the terrain -> screen px; mirrors the shader's terrain (fully morphed, raised like a change)
    function groundPx(x, z, time) {
      const y = .16 * Math.sin(x * 1.7 + time * .35) * Math.cos(z * 2.3 - time * .2)
        + .07 * Math.sin(x * 4.3 - z * 3.1 + time * .5) + .03 * Math.sin(x * 11 + z * 9) + .04;
      const c = Math.cos(.5), sn = Math.sin(.5), ty = c * y - sn * z - .35, tz = sn * y + c * z + .3, w = 3.3 - tz;
      return [(x * view.k / (view.aspect * w) + 1) / 2 * innerWidth, (1 - ty * view.k / w) / 2 * innerHeight];
    }

    const pin = document.getElementById('pin'), pinLabel = pin.querySelector('span');
    const probe = document.getElementById('probe');
    // only while the globe is a globe: not mid-intro, not turning into terrain, not behind the stats
    const pickable = () => intro > .9 && view.m < .04 && parseFloat(canvas.style.opacity || 1) > .9;
    const onCopy = (el) => el.closest && el.closest('a, button, .nav, .hero__copy, .ground__copy, .numbers, .foot');
    addEventListener('pointermove', (e) => {
      const hoverHit = pickable() && !onCopy(e.target) ? unproject(e.clientX, e.clientY) : null;
      document.documentElement.classList.toggle('over-globe', !!hoverHit);
      if (hoverHit && e.pointerType === 'mouse') {
        probe.textContent = fmt(hoverHit);
        probe.style.transform = `translate(${e.clientX + 16}px, ${e.clientY + 14}px)`;
        probe.classList.add('is-on');
      } else probe.classList.remove('is-on');
    });
    addEventListener('click', (e) => {
      if (!pickable() || onCopy(e.target)) return;
      const hit = unproject(e.clientX, e.clientY);
      if (!hit) return;
      goal[0] = hit[0];
      goal[1] = cur[1] + wrap(hit[1] - cur[1]);
      pinLabel.textContent = fmt(hit);
      probe.classList.remove('is-on');
      // a pick from the hero or step 01 carries you on to the zoom; from step 02 the globe just turns
      const r = ground.getBoundingClientRect(), p = -r.top / (r.height - innerHeight);
      if (p < .4) scrollTo({ top: scrollY + r.top + .46 * (r.height - innerHeight), behavior: reduced ? 'auto' : 'smooth' });
    });
    pinLabel.textContent = fmt(goal);

    const ground = document.getElementById('ground');
    const access = document.getElementById('access'), changeCopy = access.querySelector('.change__copy');
    let change = 0;
    const steps = ground.querySelectorAll('.step');   // the copy lives in the HTML; CSS crossfades the active one
    let step = 0;
    // scroll through #ground: first the globe turns and zooms in on one point, then it dissolves into terrain
    function scrollState() {
      const r = ground.getBoundingClientRect();
      const p = clamp01(-r.top / (r.height - innerHeight));
      const s = p < .28 ? 0 : p < .56 ? 1 : 2;
      if (s !== step) { step = s; steps.forEach((el, i) => el.classList.toggle('is-on', i === s)); }
      // fade the dust behind the stats so the numbers carry the section
      const n = document.getElementById('numbers').getBoundingClientRect().top / innerHeight;
      // ...and bring it back for the ending, where the changes light up
      const a = access.getBoundingClientRect().top / innerHeight;
      canvas.style.opacity = String(Math.max(Math.min(1, Math.max(.22, n)), clamp01((1 - a) * 1.6)));
      change = clamp01((.85 - a) / .55);
      // phone: as #ground scrolls in, the globe slides from above the hero copy to below this copy
      return [clamp01((p - .06) / .4), clamp01((p - .5) / .36), clamp01(1 - r.top / innerHeight)];
    }

    const t0 = performance.now();
    function frame(now) {
      const [wantZoom, want, drop] = scrollState();
      intro = reduced ? 1 : clamp01((now - t0 - 100) / 1900);
      zoom += (wantZoom - zoom) * (reduced ? 1 : .07);
      morph += (want - morph) * (reduced ? 1 : .07);
      // the view eases after a pick
      const k = reduced ? 1 : .06;
      cur[0] += (goal[0] - cur[0]) * k; cur[1] += (goal[1] - cur[1]) * k;
      // rebuild the cap at the new target once it has faded out (it's invisible anyway when unzoomed)
      const moved = Math.abs(goal[0] - capFor[0]) + Math.abs(wrap(goal[1] - capFor[1])) > 1e-4;
      capFade = moved ? (zoom < .3 ? 0 : Math.max(0, capFade - .08)) : Math.min(1, capFade + .04);
      if (moved && capFade === 0 && morph < .02) {
        capFor = [goal[0], goal[1]];
        aimAt(goal[0], goal[1]);
        for (let i = N; i < T; i++) place(i);
        layTerrain(goal[0], goal[1]);
        gl.bindBuffer(gl.ARRAY_BUFFER, bufSphere); gl.bufferSubData(gl.ARRAY_BUFFER, N * 12, sphere.subarray(N * 3));
        gl.bindBuffer(gl.ARRAY_BUFFER, bufR); gl.bufferSubData(gl.ARRAY_BUFFER, N * 8, rnd.subarray(N * 2));
        gl.bindBuffer(gl.ARRAY_BUFFER, bufPlane); gl.bufferSubData(gl.ARRAY_BUFFER, 0, plane);
      }
      // spin: free-running, then eased onto the angle that puts the target in front.
      // The lap is fixed while the globe is unzoomed, so the target never jumps a full turn.
      const free = reduced ? 0 : (now - t0) / 1000 * .06, aim = LON0 - cur[1], ez = ease(zoom);
      if (zoom < .002) lap = Math.round((free - aim) / TAU);
      const aspect = innerWidth / innerHeight, wide = innerWidth > 760 && aspect >= .9;   // landscape: globe right, copy left
      const grow = Math.max(ease(drop), ez);
      const push0 = .3 * Math.min(1.45, Math.max(1, aspect / 1.6));   // very wide screens push the globe further right
      Object.assign(view, {
        spin: free + (aim + lap * TAU - free) * ez, tilt: TILT + (cur[0] - TILT) * ez, ez, aspect, m: morph,
        k: fit.k + (1.9 * Math.min(1, aspect / .9) - fit.k) * grow,
        shift: (wide ? push0 : 0) * (1 - morph) * (1 - ez),
        lift: aspect < .9 ? (fit.lift + (-.32 - fit.lift) * grow) * (1 - morph) : 0,
      });
      gl.uniform1f(u.uDrop, ease(drop));
      gl.uniform1f(u.uIntro, intro);
      gl.uniform1f(u.uCap, capFade);
      gl.uniform1f(u.uSpin, view.spin);
      gl.uniform1f(u.uTilt, view.tilt);
      gl.uniform1f(u.uZoom, ez);
      mouse[0] += (target[0] - mouse[0]) * .12; mouse[1] += (target[1] - mouse[1]) * .12;
      gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform1f(u.uTime, reduced ? 0 : (now - t0) / 1000);
      gl.uniform1f(u.uMorph, morph);
      gl.uniform1f(u.uAspect, aspect);
      gl.uniform1f(u.uDpr, dpr);
      gl.uniform1f(u.uSize, (phone ? 2.6 : 2.2) * Math.min(1.5, Math.max(.9, innerHeight / 900)));   // big screens: bigger dust, or the globe goes thin
      gl.uniform1f(u.uShift, wide ? push0 : 0);   // landscape: globe on the right, copy on the left
      gl.uniform1f(u.uKHero, fit.k);
      gl.uniform1f(u.uLift0, fit.lift);
      gl.uniform2f(u.uMouse, mouse[0], mouse[1]);
      gl.drawArrays(gl.POINTS, 0, ALL);
      // the pin sits on the target while it faces us and the globe is still a globe
      const pp = project(goal[0], goal[1]);
      pin.style.transform = `translate(${pp.x}px, ${pp.y}px)`;
      const canPick = pickable();
      pin.classList.toggle('is-on', pp.front && canPick);
      pin.classList.toggle('flip', pp.x > innerWidth - 170);   // keep the label on screen near the right edge
      gl.uniform1f(u.uChange, change);
      const ft = reduced ? 0 : (now - t0) / 1000, lit = morph > .95 && parseFloat(canvas.style.opacity) > .8;
      const cr = changeCopy.getBoundingClientRect();
      BLOBS.forEach((b, i) => {
        const [fx, fy] = groundPx(b.x, b.z, ft);
        const hw = flags[i].offsetWidth / 2, cx = Math.min(innerWidth - hw - 8, Math.max(hw + 8, fx));   // stay on screen
        flags[i].style.transform = `translate(${cx}px, ${fy}px) translate(-50%, -190%)`;
        // never cover the copy (short landscape phones are tight)
        const fr = { l: cx - hw, r: cx + hw, t: fy - flags[i].offsetHeight * 2.4, b: fy };
        const clash = fr.r > cr.left && fr.l < cr.right && fr.b > cr.top && fr.t < cr.bottom;
        flags[i].classList.toggle('is-on', lit && !clash && change * 1.8 - b.d > .7);
      });
      if (!canPick) { probe.classList.remove('is-on'); document.documentElement.classList.remove('over-globe'); }
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }
})();
