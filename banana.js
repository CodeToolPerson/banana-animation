const milk = {
  id: "ingredient_milk",
  src: "assets/ingredient-milk.webp",
  aspect: 450 / 336,
  weight: 1,
  scale: 0.9,
  noFlip: true
};

const catalog = [
  {id: "bunch", src: "assets/bananas.webp", aspect: 450 / 332, weight: 3},
  {id: "single", src: "assets/banana-single.webp", aspect: 450 / 332, weight: 3},
  {id: "peeled", src: "assets/banana-peeled.webp", aspect: 450 / 336, weight: 2},
  {id: "half_peeled", src: "assets/banana-half-peeled.webp", aspect: 450 / 336, weight: 2, rest: [0.8, 1.25]},
  {id: "slice", src: "assets/banana-slice.webp", aspect: 450 / 336, weight: 2},
  {id: "banana_bread", src: "assets/banana-bread.webp", aspect: 450 / 332, weight: 1, rare: true},
  {
    id: "banana_split",
    src: "assets/banana-split.webp",
    aspect: 450 / 336,
    weight: 1,
    rare: true,
    size: 150,
    children: [
      {
        id: "treat_vanilla",
        src: "assets/treat-vanilla.webp",
        aspect: 450 / 336,
        weight: 2,
        children: [milk]
      },
      {
        id: "treat_strawberry",
        src: "assets/treat-strawberry.webp",
        aspect: 450 / 336,
        weight: 2,
        children: [
          milk,
          {id: "ingredient_strawberry", src: "assets/ingredient-strawberry.webp", aspect: 450 / 336, weight: 2, scale: 0.8},
          {id: "ingredient_strawberry_slice", src: "assets/ingredient-strawberry-slice.webp", aspect: 450 / 336, weight: 2, scale: 0.75}
        ]
      },
      {
        id: "treat_chocolate",
        src: "assets/treat-chocolate.webp",
        aspect: 450 / 336,
        weight: 2,
        children: [
          milk,
          {id: "ingredient_chocolate_bar", src: "assets/ingredient-chocolate-bar.webp", aspect: 450 / 336, weight: 2},
          {id: "ingredient_chocolate_piece", src: "assets/ingredient-chocolate-piece.webp", aspect: 450 / 336, weight: 2, scale: 0.8}
        ]
      },
      {id: "treat_cherry", src: "assets/treat-cherry.webp", aspect: 450 / 336, weight: 2, scale: 0.7}
    ]
  }
];

const CHARGE_ARM = 220;
const CHARGE_FULL = 1800;
const GRAVITY = 2400;
const MAX_BODIES = 180;
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

const stage = document.querySelector("#stage");
const pile = document.querySelector("#pile");
const sticker = document.querySelector("#sticker");
const stickerSkin = sticker.querySelector(".float");

const bodies = [];
let gesture = null;
let respawnAt = 0;

function rand(a, b) {
  return a + Math.random() * (b - a);
}

function chargePose(elapsed) {
  const t = Math.max(CHARGE_ARM, elapsed);
  const level = Math.max(0, Math.min(1, (t - CHARGE_ARM) / (CHARGE_FULL - CHARGE_ARM)));
  const scale = 1 + level * 1.3;
  let amp = 1 + level * 5;
  let rotAmp = 2 + level * 9;
  const phase = ((t - CHARGE_ARM) % 90) / 90;
  let x;
  let y;
  let rot;
  if (phase < 0.25) {
    const u = phase / 0.25;
    x = amp * u;
    y = -amp * 0.5 * u;
    rot = rotAmp * u;
  } else if (phase < 0.5) {
    const u = (phase - 0.25) / 0.25;
    x = amp * (1 - u);
    y = -amp * 0.5 + amp * 1.5 * u;
    rot = rotAmp * (1 - u);
  } else if (phase < 0.75) {
    const u = (phase - 0.5) / 0.25;
    x = -amp * u;
    y = amp * (1 - 1.5 * u);
    rot = -rotAmp * u;
  } else {
    const u = (phase - 0.75) / 0.25;
    x = -amp * (1 - u);
    y = -amp * 0.5 * (1 - u);
    rot = -rotAmp * (1 - u);
  }
  return {level, scale, x, y, rot, done: elapsed >= CHARGE_FULL};
}

function profile(trigger, level, count) {
  if (trigger === "tap") {
    return {minSize: 44, maxSize: 136, minSpeed: 520, maxSpeed: 900, spread: 0.3, inherit: false};
  }
  if (trigger === "piece") {
    return {minSize: 32, maxSize: 96, minSpeed: 620, maxSpeed: 960, spread: 0.95, inherit: true};
  }
  const grow = 1 + level * 0.5;
  return {
    minSize: 32 * grow,
    maxSize: 96 * grow,
    minSpeed: 420,
    maxSpeed: 700 + level * 800,
    spread: Math.min(0.65, 4.6 / Math.max(1, count)),
    inherit: false
  };
}

function wrapAngle(angle) {
  if (angle > -Math.PI && angle <= Math.PI) return angle;
  const wrapped = (angle + Math.PI) % (Math.PI * 2);
  return wrapped <= 0 ? wrapped + Math.PI : wrapped - Math.PI;
}

function weightOf(part) {
  return part.weight > 0 ? part.weight : 1;
}

function pickWeighted(list) {
  let total = 0;
  for (const part of list) total += weightOf(part);
  let roll = Math.random() * total;
  for (const part of list) {
    roll -= weightOf(part);
    if (roll < 0) return part;
  }
  return list[0];
}

function baseParts(list) {
  const base = list.filter((part) => !part.rare);
  return base.length > 0 ? base : list;
}

function pickPart(list, charge, source) {
  const kids = source && source.children;
  if (kids && kids.length > 0) return pickWeighted(kids);
  if (charge) {
    const rare = list.filter((part) => part.rare);
    if (rare.length > 0 && Math.random() < 0.06) return pickWeighted(rare);
  }
  return pickWeighted(baseParts(list));
}

function restOf(part) {
  if (part.rest) {
    const sign = Math.random() < 0.5 ? -1 : 1;
    return sign * rand(part.rest[0], part.rest[1]);
  }
  return rand(-0.22, 0.22);
}

function stagePoint(el) {
  const host = stage.getBoundingClientRect();
  const box = el.getBoundingClientRect();
  return {
    x: box.left + box.width / 2 - host.left,
    y: box.top + box.height / 2 - host.top,
    height: box.height
  };
}

function floorY() {
  return stage.clientHeight - 6;
}

function makePiece(kind, spec) {
  const el = document.createElement("div");
  el.className = "piece";
  el.style.width = `${spec.width}px`;
  el.style.height = `${spec.height}px`;
  const skin = document.createElement("span");
  skin.className = "skin";
  if (spec.flip) skin.style.transform = "scaleX(-1)";
  const img = document.createElement("img");
  img.src = kind.src;
  img.alt = "";
  img.draggable = false;
  skin.appendChild(img);
  el.appendChild(skin);
  pile.appendChild(el);
  if (!reduceMotion.matches && typeof skin.animate === "function") {
    skin.animate(
      [
        {transform: `${spec.flip ? "scaleX(-1) " : ""}scale(0.3)`, opacity: 0},
        {transform: `${spec.flip ? "scaleX(-1) " : ""}scale(0.62)`, opacity: 1, offset: 0.4},
        {transform: `${spec.flip ? "scaleX(-1) " : ""}scale(1)`, opacity: 1}
      ],
      {duration: 420, easing: "cubic-bezier(0.34, 1.56, 0.64, 1)"}
    );
  }
  const radius = Math.max(4, Math.min(spec.width, spec.height) * 0.5 * 0.95);
  const body = {
    el,
    skin,
    img,
    part: spec.part,
    origin: spec.origin,
    x: spec.x,
    y: spec.y,
    vx: spec.vx,
    vy: spec.vy,
    rotation: spec.rotation,
    spin: spec.spin,
    rest: spec.rest,
    width: spec.width,
    height: spec.height,
    radius,
    invMass: 1 / (radius * radius),
    lightness: 40 / radius,
    flip: spec.flip,
    held: false,
    asleep: false
  };
  el.addEventListener("pointerdown", (event) => beginHold(event, body));
  bodies.push(body);
  paint(body);
  return body;
}

function burst(opts) {
  const count = opts.count;
  const shape = profile(opts.trigger, opts.level, count);
  const made = [];
  for (let i = 0; i < count; i += 1) {
    const part = pickPart(opts.pool, opts.charge, opts.source);
    const sizeT = Math.pow(Math.random(), 1.6);
    const scale = part.scale > 0 ? part.scale : 1;
    const width = (part.size > 0 ? part.size : shape.minSize + sizeT * (shape.maxSize - shape.minSize)) * scale;
    const height = width / part.aspect;
    const angle = -Math.PI / 2 + (i - (count - 1) / 2) * shape.spread + rand(-0.15, 0.15);
    const speed = rand(shape.minSpeed, shape.maxSpeed);
    const dist = opts.blast + width * 0.35 + 1;
    const flip = !part.noFlip && Math.random() < 0.5;
    const body = makePiece(part, {
      part,
      origin: opts.childOrigin ? "child" : "item",
      width,
      height,
      flip,
      rest: restOf(part),
      x: opts.x + Math.cos(angle) * dist,
      y: opts.y + Math.sin(angle) * dist,
      vx: (shape.inherit ? opts.vx : 0) + Math.cos(angle) * speed,
      vy: (shape.inherit ? opts.vy : 0) + Math.sin(angle) * speed,
      rotation: rand(-0.3, 0.3),
      spin: rand(-3, 3)
    });
    made.push(body);
  }
  shock(opts.x, opts.y, opts.shock, made, opts.skip);
  trim();
  if (reduceMotion.matches) settleNow(made);
}

function shock(x, y, level, fresh, skip) {
  const reach = 140 + level * 380;
  const reach2 = reach * reach;
  const freshSet = new Set(fresh);
  for (const body of bodies) {
    if (freshSet.has(body) || body.held || body === skip) continue;
    const dx = body.x - x;
    const dy = body.y - y;
    const d2 = dx * dx + dy * dy;
    if (d2 >= reach2) continue;
    const dist = Math.sqrt(d2) || 1;
    const power = (1 - dist / reach) * 1100 * (0.35 + level) * Math.min(body.lightness, 2);
    body.vx += (dx / dist) * power;
    body.vy += (dy / dist) * power - power * 0.5;
    body.spin += rand(-4, 4) * (0.3 + level);
    body.asleep = false;
  }
}

function trim() {
  while (bodies.length > MAX_BODIES) {
    const index = bodies.findIndex((body) => !body.held && body.asleep);
    const at = index >= 0 ? index : 0;
    const [body] = bodies.splice(at, 1);
    if (gesture && gesture.body === body) cancelHold();
    body.el.remove();
  }
}

function settleNow(list) {
  const floor = floorY();
  list.forEach((body, index) => {
    body.vx = 0;
    body.vy = 0;
    body.spin = 0;
    body.y = floor - body.height / 2;
    body.x = 48 + ((index * 97) % Math.max(80, stage.clientWidth - 80));
    body.asleep = true;
    paint(body);
  });
}

function paint(body) {
  body.el.style.transform = `translate3d(${(body.x - body.width / 2).toFixed(2)}px, ${(body.y - body.height / 2).toFixed(2)}px, 0) rotate(${body.rotation.toFixed(4)}rad)`;
}

function supported(body, floor) {
  if (body.y + body.height / 2 >= floor - 8) return true;
  for (const other of bodies) {
    if (other === body || other.held || other.y < body.y - 2) continue;
    const dx = other.x - body.x;
    const dy = other.y - body.y;
    const minDist = body.radius + other.radius;
    if (dx * dx + dy * dy >= minDist * minDist) continue;
    if (other.asleep || other.y + other.height / 2 >= floor - 8) return true;
  }
  return false;
}

function freeze(body) {
  body.vx = 0;
  body.vy = 0;
  body.spin = 0;
  body.quiet = 0;
  body.asleep = true;
  paint(body);
}

function step(dt) {
  const floor = floorY();
  const width = stage.clientWidth;
  for (const body of bodies) {
    if (body.held || body.asleep) continue;
    body.vy += GRAVITY * dt;
    const drag = 1 / (1 + 0.25 * dt * body.lightness);
    body.vx *= drag;
    body.vy *= drag;
    body.spin *= 1 / (1 + 2 * dt);
    body.x += body.vx * dt;
    body.y += body.vy * dt;
    body.rotation += body.spin * dt;
  }
  collide();
  for (const body of bodies) {
    if (body.held || body.asleep) continue;
    const halfW = body.width * 0.45;
    if (body.x - halfW < 0) {
      body.x = halfW;
      if (body.vx < 0) body.vx *= -0.4;
    } else if (body.x + halfW > width) {
      body.x = width - halfW;
      if (body.vx > 0) body.vx *= -0.4;
    }
    const bottom = body.y + body.height / 2;
    if (bottom >= floor) {
      body.y = floor - body.height / 2;
      if (body.vy > 0) {
        body.vy = body.vy <= 180 ? 0 : -body.vy * Math.min(0.5, 0.15 + 0.12 * body.lightness);
      }
      body.vx *= 1 - Math.min(1, 5 * dt);
      if (Math.abs(body.vx) > 60) {
        body.spin += (body.vx / body.radius - body.spin) * Math.min(1, 6 * dt);
      }
      if (Math.abs(body.vx) < 36) body.vx = 0;
      const err = wrapAngle(body.rotation - body.rest);
      body.spin -= err * 40 * dt;
      body.spin *= 1 / (1 + 8 * dt);
      if (body.spin > 9) body.spin = 9;
      else if (body.spin < -9) body.spin = -9;
    }
    const speed = Math.hypot(body.vx, body.vy);
    if (supported(body, floor) && speed < 80) {
      body.spin *= 0.5;
      body.quiet = (body.quiet || 0) + dt;
      if (body.quiet >= 0.12) freeze(body);
      else paint(body);
    } else {
      body.quiet = 0;
      paint(body);
    }
  }
}

function collide() {
  for (let i = 0; i < bodies.length; i += 1) {
    const a = bodies[i];
    if (a.held) continue;
    for (let j = i + 1; j < bodies.length; j += 1) {
      const b = bodies[j];
      if (b.held || (a.asleep && b.asleep)) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const minDist = a.radius + b.radius;
      const dist2 = dx * dx + dy * dy;
      if (dist2 >= minDist * minDist) continue;
      const dist = Math.sqrt(dist2) || 0.0001;
      const nx = dx / dist;
      const ny = dy / dist;
      const overlap = minDist - dist;
      const relN = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
      const aSpeed = Math.hypot(a.vx, a.vy);
      const bSpeed = Math.hypot(b.vx, b.vy);
      const slow = a.asleep || b.asleep || (aSpeed < 90 && bSpeed < 90);
      if (slow) {
        if (overlap > 0.25) {
          const corr = (overlap - 0.25) * 0.5;
          if (a.asleep) {
            b.x += nx * corr;
            b.y += ny * corr;
          } else if (b.asleep) {
            a.x -= nx * corr;
            a.y -= ny * corr;
          } else {
            const inv = a.invMass + b.invMass;
            const shareA = a.invMass / inv;
            a.x -= nx * corr * shareA;
            a.y -= ny * corr * shareA;
            b.x += nx * corr * (1 - shareA);
            b.y += ny * corr * (1 - shareA);
          }
        }
        if (relN < 0 && !a.asleep && !b.asleep) {
          const inv = a.invMass + b.invMass;
          const impulse = -relN / inv;
          a.vx -= nx * impulse * a.invMass;
          a.vy -= ny * impulse * a.invMass;
          b.vx += nx * impulse * b.invMass;
          b.vy += ny * impulse * b.invMass;
        } else if (a.asleep) {
          const into = b.vx * nx + b.vy * ny;
          if (into < 0) {
            b.vx -= nx * into;
            b.vy -= ny * into;
          }
        } else if (b.asleep) {
          const into = a.vx * nx + a.vy * ny;
          if (into > 0) {
            a.vx -= nx * into;
            a.vy -= ny * into;
          }
        }
        continue;
      }
      if (overlap > 0.25) {
        const corr = (overlap - 0.25) * 0.8;
        const inv = a.invMass + b.invMass;
        const shareA = a.invMass / inv;
        a.x -= nx * corr * shareA;
        a.y -= ny * corr * shareA;
        b.x += nx * corr * (1 - shareA);
        b.y += ny * corr * (1 - shareA);
      }
      if (relN >= 0) continue;
      const inv = a.invMass + b.invMass;
      const bounce = relN < -150 ? 0.28 : 0;
      const impulse = -(1 + bounce) * relN / inv;
      a.vx -= nx * impulse * a.invMass;
      a.vy -= ny * impulse * a.invMass;
      b.vx += nx * impulse * b.invMass;
      b.vy += ny * impulse * b.invMass;
    }
  }
}

function explodeSticker(level) {
  if (sticker.classList.contains("is-broken")) return;
  const origin = stagePoint(sticker);
  sticker.classList.add("is-broken");
  stickerSkin.style.transform = "";
  const count = level > 0 ? Math.round(5 + level * (22 - 5)) : 8;
  burst({
    x: origin.x,
    y: origin.y,
    vx: 0,
    vy: 0,
    count,
    level,
    trigger: level > 0 ? "charge" : "tap",
    pool: catalog,
    charge: level > 0,
    blast: Math.max(16, origin.height * 0.15 * (level > 0 ? 1 + level * 1.3 : 1)),
    shock: level > 0 ? level : 0.3
  });
  respawnAt = performance.now() + 1200;
}

function explodeBody(body, level) {
  const kids = body.part.children || [];
  const canSplit = kids.length > 0 || body.origin !== "child";
  if (!canSplit) {
    shock(body.x, body.y, level, [], body);
    return;
  }
  const vx = body.vx;
  const vy = body.vy;
  const x = body.x;
  const y = body.y;
  const radius = body.radius;
  body.el.remove();
  const index = bodies.indexOf(body);
  if (index >= 0) bodies.splice(index, 1);
  const nested = kids.length > 0;
  burst({
    x,
    y,
    vx,
    vy,
    count: Math.round(5 + level * 17),
    level,
    trigger: "charge",
    pool: nested ? kids : catalog,
    charge: true,
    source: nested ? body.part : null,
    childOrigin: nested,
    blast: radius * (1 + level * 1.3) * 0.6,
    shock: level
  });
}

function popBurst(body) {
  const vx = body.vx;
  const vy = body.vy;
  hop(body);
  burst({
    x: body.x,
    y: body.y,
    vx,
    vy,
    count: 3,
    level: 0,
    trigger: "piece",
    pool: catalog,
    charge: false,
    blast: Math.max(12, body.radius),
    shock: 0.22,
    skip: body
  });
}

function hop(body) {
  if (!reduceMotion.matches && typeof body.img.animate === "function") {
    body.img.animate(
      [
        {transform: "scale(1)"},
        {transform: "scale(1.25, 0.8)", offset: 0.3},
        {transform: "scale(0.9, 1.12)", offset: 0.6},
        {transform: "scale(1)"}
      ],
      {duration: 360, easing: "cubic-bezier(0.34, 1.56, 0.64, 1)"}
    );
  }
  body.vy -= 380 * body.lightness;
  body.vx += (Math.random() < 0.5 ? -1 : 1) * rand(60, 140) * body.lightness;
  body.spin += rand(-3, 3);
  body.asleep = false;
  body.quiet = 0;
}

function applyCharge(pose) {
  const transform = `translate3d(${pose.x.toFixed(2)}px, ${pose.y.toFixed(2)}px, 0) rotate(${pose.rot.toFixed(2)}deg) scale(${pose.scale.toFixed(3)})`;
  if (gesture.body) {
    const flip = gesture.body.flip ? "scaleX(-1) " : "";
    gesture.body.skin.style.transform = flip + transform;
  } else {
    stickerSkin.style.transform = transform;
  }
}

function beginHold(event, body) {
  if (event.button !== undefined && event.button !== 0) return;
  if (gesture) cancelHold();
  event.preventDefault();
  const el = body ? body.el : sticker;
  try { el.setPointerCapture(event.pointerId); } catch (err) { /* 合成事件没有指针捕获 */ }
  gesture = {
    pointerId: event.pointerId,
    body: body || null,
    start: performance.now(),
    armed: false
  };
  if (body) {
    body.held = true;
    body.asleep = false;
    body.el.classList.add("is-charging");
  }
}

function armHold() {
  if (!gesture || gesture.armed) return;
  gesture.armed = true;
  if (gesture.body) gesture.body.el.classList.add("is-charging");
  else sticker.classList.add("is-charging");
}

function clearChargeStyle() {
  if (!gesture) return;
  if (gesture.body) {
    gesture.body.skin.style.transform = gesture.body.flip ? "scaleX(-1)" : "";
    gesture.body.el.classList.remove("is-charging");
    gesture.body.held = false;
  } else {
    sticker.classList.remove("is-charging");
    stickerSkin.style.transform = "";
  }
}

function cancelHold() {
  clearChargeStyle();
  gesture = null;
}

function finishHold(forceFull) {
  if (!gesture) return;
  const elapsed = performance.now() - gesture.start;
  const armed = gesture.armed || elapsed >= CHARGE_ARM;
  const level = forceFull ? 1 : armed ? chargePose(elapsed).level : 0;
  const body = gesture.body;
  clearChargeStyle();
  gesture = null;
  if (body) {
    if (armed) explodeBody(body, level);
    else if (body.origin === "child") {
      hop(body);
      shock(body.x, body.y, 0.22, [], body);
    } else popBurst(body);
    return;
  }
  explodeSticker(armed ? Math.max(level, 0.04) : 0);
}

function onPointerUp(event) {
  if (!gesture || event.pointerId !== gesture.pointerId) return;
  finishHold(false);
}

sticker.addEventListener("pointerdown", (event) => {
  if (sticker.classList.contains("is-broken")) return;
  beginHold(event, null);
});
window.addEventListener("pointerup", onPointerUp);
window.addEventListener("pointercancel", onPointerUp);

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.033, (now - last) / 1000);
  last = now;
  if (gesture && !gesture.armed && now - gesture.start >= CHARGE_ARM) armHold();
  if (gesture && gesture.armed && !reduceMotion.matches) {
    const pose = chargePose(now - gesture.start);
    applyCharge(pose);
    if (pose.done) finishHold(true);
  }
  if (!reduceMotion.matches) step(dt);
  if (respawnAt && now >= respawnAt) {
    respawnAt = 0;
    sticker.classList.remove("is-broken");
    if (!reduceMotion.matches && typeof stickerSkin.animate === "function") {
      stickerSkin.animate(
        [{transform: "scale(0.4)", opacity: 0}, {transform: "scale(1)", opacity: 1}],
        {duration: 420, easing: "cubic-bezier(0.34, 1.56, 0.64, 1)"}
      );
    }
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
