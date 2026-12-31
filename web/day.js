// Time of day round the castle. The sun keeps its real path over Elmina on a day in late March; the moon is a full one, opposite the sun.
// Lamps, torches, lit windows and the canoes' course are imagined. The kitchen and the town's hearths come from the furnishings.
import * as T from 'three';
import { sea } from './relief.js?2';
Object.assign(sea.shine, { value: new T.Color(0, 0, 0) }); Object.assign(sea.glow, { value: new T.Color(0, 0, 0) }); Object.assign(sea.sun, { value: new T.Vector3(0, 1, 0) });
const K = 1 / 7, RAD = Math.PI / 180, LAT = 5.08 * RAD, AXIS = 132 * RAD;        // AXIS: compass direction of +x, from the long walls on OpenStreetMap
const v = (x, y, z) => new T.Vector3(x * K, z * K, -y * K);
export function sunAt(hour) {                                       // unit vector towards the sun, day and night of equal length
  const H = (hour - 12) * 15 * RAD, e = -Math.sin(H), n = -Math.sin(LAT) * Math.cos(H), up = Math.cos(LAT) * Math.cos(H);
  return new T.Vector3(e * Math.sin(AXIS) + n * Math.cos(AXIS), up, -(e * Math.sin(AXIS - Math.PI / 2) + n * Math.cos(AXIS - Math.PI / 2)));
}
// sun height in degrees: sky above, at the horizon, near the sun; light: colour, strength; sky light: above, below, strength; sea shine
const SKY = [
  [-16, 0x060a1a, 0x141d36, 0x141d36, 0x9fb6ea, 1.0, 0x6d84c4, 0x2a2c3a, .8, .30],
  [-8, 0x141f42, 0x3d3f63, 0x7a4f63, 0x9fb6ea, .5, 0x7686bd, 0x3a3540, .8, .55],
  [-3, 0x33467a, 0x84728f, 0xe08a62, 0xff8a50, 0, 0x9a96bd, 0x5a4a48, .85, .85],
  [1, 0x5873a4, 0xc3a3a6, 0xffa75e, 0xff8c48, 1.3, 0xc6b4c2, 0x7a6256, 1.05, .8],
  [8, 0x6f93bf, 0xdcc9b8, 0xffd59a, 0xffc07c, 2.7, 0xdcd6dc, 0x8a7664, 1.3, .35],
  [22, 0x7ea6cb, 0xc9d3d8, 0xdcd8cc, 0xffe6c0, 3.1, 0xe4eaf2, 0x8d7f70, 1.6, .06],
  [35, 0x7ba5cd, 0xc3d0d8, 0xc3d0d8, 0xfff0d8, 3.2, 0xe6edf5, 0x8d7f70, 1.7, 0]];
const rgb = h => new T.Color().setHex(h, T.LinearSRGBColorSpace);       // display values, kept as they are
function look(h) {
  let i = 0;
  while (i < SKY.length - 2 && h > SKY[i + 1][0]) i++;
  const a = SKY[i], b = SKY[i + 1], t = T.MathUtils.clamp((h - a[0]) / (b[0] - a[0]), 0, 1);
  return a.map((p, k) => [1, 2, 3].includes(k) ? rgb(p).lerp(rgb(b[k]), t) : [4, 6, 7].includes(k) ? new T.Color(p).lerp(new T.Color(b[k]), t) : p + (b[k] - p) * t);
}

export function makeDay({ scene, cam, sun, hemi, calm, few }) {
  const here = { hour: 15, night: 0 }, clock = { value: 0 }, dark = { value: 0 };
  const sky = new T.ShaderMaterial({
    side: T.BackSide, depthWrite: false, depthTest: false, fog: false, toneMapped: false,
    uniforms: { top: { value: new T.Color() }, rim: { value: new T.Color() }, glow: { value: new T.Color() }, sunDir: { value: new T.Vector3() }, stars: { value: 0 } },
    vertexShader: 'varying vec3 at; void main(){ at = position; gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.); }',
    fragmentShader: `varying vec3 at; uniform vec3 top, rim, glow, sunDir; uniform float stars;
float h3(vec3 q){ return fract(sin(dot(q, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
void main(){ vec3 d = normalize(at); float up = max(d.y, 0.);
  float side = max(dot(normalize(d.xz + 1e-5), normalize(sunDir.xz + 1e-5)), 0.), toSun = dot(d, sunDir);
  vec3 c = mix(rim, glow, side * side);
  c = mix(c, top, 1. - exp(-up * 4.2));
  c += glow * pow(max(toSun, 0.), 24.) * .22 * smoothstep(-.14, .05, sunDir.y);
  c = mix(c, vec3(1., .96, .86), smoothstep(.99980, .99990, toSun) * step(0., d.y));
  float moon = dot(d, -sunDir);
  c += vec3(.35, .42, .60) * pow(max(moon, 0.), 90.) * .35 * stars;
  c = mix(c, vec3(.93, .94, .90) * (.86 + .14 * h3(floor(d * 190.))), smoothstep(.99980, .99988, moon) * smoothstep(-.02, .06, -sunDir.y) * step(0., d.y));
  vec3 g = d * 90., cell = floor(g), f = fract(g) - .5; float r = h3(cell);
  c += step(.985, r) * smoothstep(.34, .0, length(f - (vec3(h3(cell + 3.), h3(cell + 7.), h3(cell + 9.)) - .5) * .4)) * (.35 + .65 * h3(cell + 5.)) * stars * smoothstep(.02, .25, d.y);
  gl_FragColor = vec4(c, 1.); }` });
  const dome = new T.Mesh(new T.SphereGeometry(10, 48, 24), sky);
  dome.frustumCulled = false;
  dome.renderOrder = -10;
  scene.add(dome);

  // flames: one set of points; a flat glow on the ground under the open fires
  const spots = [];                                                  // place, size in metres, how much it flickers
  const flame = (x, y, z, size, shake) => spots.push([x, y, z, size, shake]);
  const lamps = [];
  const lamp = (x, y, z, power, reach, shake = .06) => { const l = new T.PointLight(0xff9440, 0, reach * K, 1.7); l.position.copy(v(x, y, z)); l.userData = { power, shake, seed: x }; lamps.push(l); };
  flame(6.9, -9.0, 3.3, 1.5, .05); lamp(6.9, -9.6, 3.1, 1.7, 26);          // inner gate
  flame(3.4, 10.4, 4.0, 1.5, .05); lamp(4.6, 10.4, 3.9, 2.6, 34);          // porch of the Great Court
  if (!few) {
    flame(1.9, -22.4, 2.4, 1.4, .05); lamp(2.4, -23.4, 2.4, 1.5, 24);      // outer gate
    flame(63.2, 33.0, 7.6, 1.5, .05); lamp(63.2, 32, 7.6, 1.6, 30);        // sentry on the sea battery
  }
  const group = new T.Group(), pools = [];
  let points = null, disc = null;
  const walkLamp = new T.PointLight(0xffb46a, 0, 13 * K, 1.5);        // a lantern for whoever walks here after dark
  lamps.forEach(l => group.add(l));
  const iron = new T.MeshStandardMaterial({ color: 0x15120f, roughness: .8 });
  for (const [x, y, foot, top] of few ? [] : [[1.9, -22.4, -.35, 2.2], [63.2, 33.0, 5.3, 7.4]]) {   // torches on stands
    const pole = new T.Mesh(new T.CylinderGeometry(.035 * K, .045 * K, (top - foot) * K, 6), iron), cup = new T.Mesh(new T.CylinderGeometry(.16 * K, .07 * K, .2 * K, 8), iron);
    pole.position.copy(v(x, y, (foot + top) / 2)); cup.position.copy(v(x, y, top));
    group.add(pole, cup);
  }
  group.add(walkLamp);
  group.visible = false;
  scene.add(group);

  const panes = new T.Group(), lit = [];
  const paneStuff = new T.MeshBasicMaterial({ color: new T.Color(1.15, .50, .13), transparent: true, opacity: 0, fog: true });
  panes.visible = false;
  scene.add(panes);
  function windows(leaves) {                                         // about half of the upper windows; never the rooms where captives were held
    const done = new Set(), up = new T.Vector3(0, 1, 0);
    for (const l of leaves) {
      if (l.door || !l.mate || done.has(l)) continue;
      done.add(l); done.add(l.mate);
      const x = l.at.x / K, y = -l.at.z / K, box = new T.Box3().setFromObject(l.node), mid = box.getCenter(new T.Vector3()), high = box.getSize(new T.Vector3()).y;
      if (mid.y < 5.4 * K || Math.abs(Math.sin(x * 12.9 + y * 78.2 + mid.y * 90) * 437.5 % 1) > .5) continue;
      const tip = l.mate.hinge.clone().sub(l.hinge), wide = Math.hypot(tip.x, tip.z);
      tip.y = 0; tip.normalize();
      const out = tip.clone().applyAxisAngle(up, l.sign * Math.PI / 2), m = new T.Mesh(new T.PlaneGeometry(wide, high), paneStuff);
      m.position.set((l.hinge.x + l.mate.hinge.x) / 2, mid.y, (l.hinge.z + l.mate.hinge.z) / 2).addScaledVector(out, -.22 * K);
      m.rotation.y = Math.atan2(out.x, out.z);
      panes.add(m);
      lit.push(l, l.mate);
    }
    return lit;
  }
  function build() {
    if (points) { group.remove(points, disc); points.geometry.dispose(); }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(spots.flatMap(s => v(s[0], s[1], s[2]).toArray()), 3));
    g.setAttribute('what', new T.Float32BufferAttribute(spots.flatMap(s => [s[3] * K, s[4]]), 2));
    points = new T.Points(g, new T.ShaderMaterial({
      transparent: true, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false, uniforms: { clock, dark, tall: { value: 800 } },
      vertexShader: `attribute vec2 what; uniform float clock, tall; varying float lit; void main(){ vec4 p = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * p;
        float s = position.x * 31. + position.z * 17.; lit = 1. - what.y * (.5 + .5 * sin(clock * 9. + s) * sin(clock * 5.3 + s * 1.7));
        gl_PointSize = max(what.x * tall * projectionMatrix[1][1] / -p.z * (.85 + .15 * lit), 3.); }`,
      fragmentShader: `uniform float dark; varying float lit; void main(){ float d = length(gl_PointCoord - .5) * 2.; float core = smoothstep(.22, .0, d), halo = pow(max(1. - d, 0.), 2.6);
        gl_FragColor = vec4((vec3(1., .86, .55) * core + vec3(1., .46, .13) * halo * .75) * lit * dark, 1.); }` }));
    points.frustumCulled = false;
    disc = new T.InstancedMesh(new T.CircleGeometry(1, 28).rotateX(-Math.PI / 2), new T.ShaderMaterial({
      transparent: true, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false, uniforms: { clock, dark },
      vertexShader: 'varying vec2 q; varying float s; void main(){ q = position.xz; s = instanceMatrix[3].x * 31.; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.); }',
      fragmentShader: 'uniform float clock, dark; varying vec2 q; varying float s; void main(){ float d = 1. - length(q); gl_FragColor = vec4(vec3(1., .42, .12) * d * d * .55 * dark * (.85 + .15 * sin(clock * 7. + s)), 1.); }' }), Math.max(pools.length, 1));
    pools.forEach(([x, y, z, r], i) => disc.setMatrixAt(i, new T.Matrix4().compose(v(x, y, z), new T.Quaternion(), new T.Vector3(r * K, 1, r * K))));
    disc.count = pools.length;
    disc.frustumCulled = false;
    group.add(points, disc);
  }

  // from the furnishings: fires at the hearths, a lantern on each ship, and canoes with their crews
  const boats = [], held = [];
  function furnishings(root, past, things) {
    const find = re => { const out = []; root.traverse(o => { if (re.test(o.name) && !re.test(o.parent?.name || '')) out.push(o); }); return out; };
    const at = o => { const p = new T.Vector3().setFromMatrixPosition(o.matrixWorld); return [p.x / K, -p.z / K, p.y / K]; };
    for (const o of find(/^Hearth/)) { const [x, y, z] = at(o); flame(x, y, z + .45, 2.6, .3); pools.push([x, y, z + .28, 6]); }
    for (const o of find(/^Kitchen/)) { const [x, y, z] = at(o); flame(x, y, z + 1.0, 1.8, .3); lamp(x, y - .9, z + 1.5, 1.5, 18, .2); group.add(lamps.at(-1)); }
    find(/^House/).forEach((o, i) => { if (i % 5 === 0) { const [x, y, z] = at(o); pools.push([x, y, z + .35, 7.5]); } });      // cooking fires between the houses
    for (const o of find(/^Ship/)) { const [x, y, z] = at(o); flame(x - 9, y - 9, z + 9, 5, .05); flame(x + 7, y + 7, z + 7, 4, .05); }
    flame(-342, -4, 22, 5, .05);                                       // the fort on the hill
    const shape = re => { const o = find(re)[0], out = []; if (!o) return out; const back = o.matrixWorld.clone().invert(); o.traverse(m => { if (m.isMesh) out.push([m.geometry, m.material, back.clone().multiply(m.matrixWorld), m.userData.about ? m.userData : m.parent.userData]); }); return out; };
    const big = shape(/^Canoe_?9/), small = shape(/^Canoe_?4/);
    let fisher = [];
    root.traverse(o => { if (!fisher.length && o.isMesh && /with a paddle/.test(o.userData.about || o.parent?.userData.about || '')) fisher = [[o.geometry, o.material]]; });
    const crewed = (hull, seats, course, speed, start, torch) => {
      const b = new T.Group();
      for (const [g, m, place, note] of hull) { const q = new T.Mesh(g, m); q.applyMatrix4(place); q.castShadow = false; q.userData = { mark: 'I', about: note.about + ' The crew and the course of this one are imagined.' }; b.add(q); things.push(q); }
      for (const x of seats) for (const [g, m] of fisher) { const q = new T.Mesh(g, m); q.scale.setScalar(K * 7); q.position.set(x * K, .16 * K, 0); q.rotation.y = Math.PI / 2; q.userData = { mark: 'I', about: 'A paddler in a canoe. Face, dress and place are imagined.' }; b.add(q); things.push(q); }
      if (torch) { const s = new T.Mesh(new T.CylinderGeometry(.02 * K, .02 * K, 1.1 * K, 5), new T.MeshStandardMaterial({ color: 0x2a1c10 })); s.position.set(1.4 * K, .65 * K, 0); b.add(s); }
      past.add(b);
      boats.push({ b, curve: new T.CatmullRomCurve3(course.map(([x, y]) => v(x, y, -7.4)), true), speed, at: start, torch: torch && spots.push([0, 0, 0, 2.4, .25]) - 1 });
    };
    if (big.length && fisher.length) {
      const trip = [[100, 34], [200, 90], [340, 190], [525, 300], [545, 340], [510, 335], [330, 215], [190, 116], [104, 52]];
      crewed(big, [-2.6, -.9, .9, 2.5], trip, 3.4, .06); crewed(big, [-2.6, -.9, .9, 2.5], trip, 3.4, .52);
      crewed(small, [-.7], [[112, -40], [150, -58], [178, -20], [150, 14], [116, 0]], 1.5, .1, true);
      crewed(small, [-.7], [[120, 60], [150, 90], [120, 122], [78, 112], [92, 84]], 1.4, .5, true);
      crewed(small, [-.7], [[190, -100], [250, -120], [270, -60], [215, -40]], 1.5, .3, true);
    }
    for (const m of things) if (/^Captive/.test(m.userData.about || '')) held.push(m);      // work was by day only
    build();
  }
  build();

  let last = null;
  const dir = new T.Vector3(), face = new T.Vector3(), fogA = new T.Color(), fogB = new T.Color();
  function set(hour) {                                               // returns true when the shadows have to be drawn again
    here.hour = (hour % 24 + 24) % 24;
    dir.copy(sunAt(here.hour));
    const h = Math.asin(dir.y) / RAD, [, top, rim, glow, light, power, above, below, soft, shine] = look(h);
    here.height = h;
    sky.uniforms.top.value.copy(top); sky.uniforms.rim.value.copy(rim); sky.uniforms.glow.value.copy(glow); sky.uniforms.sunDir.value.copy(dir);
    sky.uniforms.stars.value = T.MathUtils.smoothstep(-h, 4, 13);
    fogA.copy(rim); fogB.copy(glow);
    sun.color.copy(light); sun.intensity = power;
    sun.position.copy(dir).multiplyScalar(h < -3 ? -18.7 : 18.7);
    if (sun.position.y < .6) sun.position.y = .6;
    hemi.color.copy(above); hemi.groundColor.copy(below); hemi.intensity = soft;
    sea.shine.value.copy(rim).lerp(glow, .35).convertSRGBToLinear().multiplyScalar(shine);
    sea.glow.value.copy(glow).convertSRGBToLinear().multiplyScalar(shine);
    sea.sun.value.copy(dir);
    here.night = dark.value = T.MathUtils.smoothstep(-h, -3, 5);
    group.visible = here.night > 0;
    panes.visible = here.night > 0;
    paneStuff.opacity = here.night;
    for (const m of held) m.visible = h > 0;
    const moved = !last || last.angleTo(sun.position) > .012;
    if (moved) last = sun.position.clone();
    return moved;
  }
  const p = new T.Vector3(), q = new T.Vector3();
  function frame(dt, walking, tall) {
    if (!calm) clock.value += dt;
    sea.time.value = clock.value;
    cam.getWorldDirection(face);
    const side = Math.max(0, (face.x * dir.x + face.z * dir.z) / (Math.hypot(face.x, face.z) * Math.hypot(dir.x, dir.z) + 1e-6));
    scene.fog.color.copy(fogA).lerp(fogB, side * side).convertSRGBToLinear();
    points.material.uniforms.tall.value = tall / 2;
    if (group.visible) {
      for (const l of lamps) l.intensity = l.userData.power * here.night * (1 - l.userData.shake * (.5 + .5 * Math.sin(clock.value * 8 + l.userData.seed) * Math.sin(clock.value * 4.7)));
      walkLamp.intensity = walking ? here.night * .55 : 0;
      walkLamp.position.copy(cam.position); walkLamp.position.y -= .3 * K;
    }
    for (const c of boats) {
      const len = c.long ||= c.curve.getLength();
      if (!calm) c.at = (c.at + c.speed * K * dt / len) % 1;
      c.curve.getPointAt(c.at, p); c.curve.getTangentAt(c.at, q);
      c.b.position.copy(p);
      c.b.position.y += (Math.sin(clock.value * 1.3 + len) * .07 - .12) * K;
      c.b.rotation.set(Math.sin(clock.value * 1.1 + len) * .035, Math.atan2(-q.z, q.x), Math.sin(clock.value * .9 + len * 2) * .025, 'YXZ');
      if (c.torch) points.geometry.attributes.position.setXYZ(c.torch, p.x + q.x * 1.4 * K, p.y + 1.2 * K, p.z + q.z * 1.4 * K);
    }
    if (boats.length) points.geometry.attributes.position.needsUpdate = true;
  }
  return { here, boats, set, frame, windows, furnishings };
}
