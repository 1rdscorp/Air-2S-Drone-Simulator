import { type ChapterId, FILM } from '../howto/film';

/**
 * The pictures of the film "How to fly": flat drawings on a 2D canvas, worked out from
 * the chapter and the second in it and from nothing else, so the same moment always
 * looks the same. Everything is laid out on a sheet of 1280 × 720 and scaled to the
 * canvas. The shapes are our own: no maker's artwork.
 */

type Ctx = CanvasRenderingContext2D;

export const SHEET = { width: 1280, height: 720 } as const;

const INK = '#e6edf3';
const DIM = 'rgb(230 237 243 / 62%)';
const FAINT = 'rgb(230 237 243 / 22%)';
const PANEL = '#18202b';
const EDGE = '#34404f';
const GOLD = '#ffd166';
const GREEN = '#3fb950';
const RED = '#f85149';
const BLUE = '#58a6ff';
const GREY = '#8b949e';

const clamp01 = (value: number): number => Math.min(Math.max(value, 0), 1);

/** 0 before `from`, 1 after `to`, smooth in between. */
const ramp = (time: number, from: number, to: number): number => {
  const share = clamp01((time - from) / (to - from));
  return share * share * (3 - 2 * share);
};

/** 1 between two moments, with soft ends. */
const during = (time: number, from: number, to: number, soft = 0.4): number =>
  Math.min(ramp(time, from, from + soft), 1 - ramp(time, to - soft, to));

function words(
  ctx: Ctx,
  text: string,
  x: number,
  y: number,
  size: number,
  colour: string = INK,
  align: CanvasTextAlign = 'left',
  weight = 600,
): void {
  ctx.font = `${weight} ${size}px system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = colour;
  ctx.fillText(text, x, y);
}

function box(
  ctx: Ctx,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
  fill: string | null,
  stroke: string | null = null,
  line = 2,
): void {
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, radius);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = line;
    ctx.stroke();
  }
}

function disc(ctx: Ctx, x: number, y: number, radius: number, fill: string): void {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
}

function ring(ctx: Ctx, x: number, y: number, radius: number, stroke: string, line = 2): void {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.strokeStyle = stroke;
  ctx.lineWidth = line;
  ctx.stroke();
}

function stroke(ctx: Ctx, points: readonly number[], colour: string, line = 3): void {
  ctx.beginPath();
  ctx.moveTo(points[0] ?? 0, points[1] ?? 0);
  for (let index = 2; index < points.length; index += 2) {
    ctx.lineTo(points[index] ?? 0, points[index + 1] ?? 0);
  }
  ctx.strokeStyle = colour;
  ctx.lineWidth = line;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke();
}

/** An arrow from one spot to another. */
function arrow(
  ctx: Ctx,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  colour: string,
  line = 4,
): void {
  const angle = Math.atan2(y1 - y0, x1 - x0);
  const head = 12 + line;
  stroke(ctx, [x0, y0, x1, y1], colour, line);
  stroke(
    ctx,
    [
      x1 - head * Math.cos(angle - 0.5),
      y1 - head * Math.sin(angle - 0.5),
      x1,
      y1,
      x1 - head * Math.cos(angle + 0.5),
      y1 - head * Math.sin(angle + 0.5),
    ],
    colour,
    line,
  );
}

/** A key of the keyboard; `lit` from 0 to 1 is how far it is pressed. */
function keyCap(ctx: Ctx, x: number, y: number, label: string, lit = 0, width = 58): void {
  const height = 58;
  const down = lit * 3;
  box(ctx, x - width / 2, y - height / 2 + 5, width, height, 10, '#0b0f15');
  box(
    ctx,
    x - width / 2,
    y - height / 2 + down,
    width,
    height,
    10,
    lit > 0.5 ? GOLD : '#263140',
    lit > 0.5 ? GOLD : EDGE,
  );
  words(
    ctx,
    label,
    x,
    y + down + 1,
    label.length > 2 ? 17 : 24,
    lit > 0.5 ? '#0d1117' : INK,
    'center',
    700,
  );
}

/** The aircraft from above; heading 0 points up the sheet. */
function droneTop(ctx: Ctx, x: number, y: number, size: number, heading: number, spin: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(heading);
  ctx.scale(size, size);
  const arms: readonly [number, number][] = [
    [-46, -40],
    [46, -40],
    [-46, 44],
    [46, 44],
  ];
  for (const [ax, ay] of arms) {
    stroke(ctx, [0, 0, ax, ay], '#56616f', 9);
  }
  box(ctx, -17, -40, 34, 78, 12, '#aab4c0', '#6c7785', 2);
  box(ctx, -9, -44, 18, 12, 4, '#2b3440');
  arms.forEach(([ax, ay], index) => {
    disc(ctx, ax, ay, 30, 'rgb(170 190 215 / 16%)');
    ring(ctx, ax, ay, 30, 'rgb(170 190 215 / 30%)', 1.5);
    const turn = spin * (index % 2 === 0 ? 1 : -1) + index;
    stroke(
      ctx,
      [
        ax - 27 * Math.cos(turn),
        ay - 27 * Math.sin(turn),
        ax + 27 * Math.cos(turn),
        ay + 27 * Math.sin(turn),
      ],
      'rgb(230 237 243 / 55%)',
      3,
    );
    disc(ctx, ax, ay, 6, '#3c4654');
  });
  // The lights: red in front, green behind.
  disc(ctx, -46, -40, 4, RED);
  disc(ctx, 46, -40, 4, RED);
  disc(ctx, 0, 34, 4, GREEN);
  ctx.restore();
}

/**
 * The aircraft from the side, nose to the right.
 * @param lean radians, nose down positive
 * @param spin 0 for motors off, otherwise the turn of the propellers
 * @param camera the tilt of the camera in radians, 0 level, negative down
 */
function droneSide(
  ctx: Ctx,
  x: number,
  y: number,
  size: number,
  lean: number,
  spin: number,
  camera = 0,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(lean);
  ctx.scale(size, size);
  // Legs, arms, body.
  stroke(ctx, [-34, 4, -40, 22], '#56616f', 5);
  stroke(ctx, [30, 4, 36, 22], '#56616f', 5);
  stroke(ctx, [-56, -10, 56, -10], '#56616f', 7);
  box(ctx, -40, -14, 80, 24, 10, '#aab4c0', '#6c7785', 2);
  // The camera under the nose.
  ctx.save();
  ctx.translate(34, 14);
  ctx.rotate(-camera);
  box(ctx, -9, -8, 20, 16, 5, '#2b3440', '#6c7785', 1.5);
  disc(ctx, 9, 0, 5, BLUE);
  ctx.restore();
  for (const px of [-56, 56]) {
    stroke(ctx, [px, -10, px, -20], '#56616f', 5);
    const half = spin === 0 ? 30 : 30 * (0.35 + 0.65 * Math.abs(Math.cos(spin + px)));
    if (spin !== 0) {
      ctx.beginPath();
      ctx.ellipse(px, -21, 31, 4, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgb(170 190 215 / 22%)';
      ctx.fill();
    }
    stroke(ctx, [px - half, -21, px + half, -21], 'rgb(230 237 243 / 75%)', 3);
  }
  disc(ctx, 40, -4, 3, RED);
  disc(ctx, -40, -4, 3, GREEN);
  ctx.restore();
}

/** One stick of a controller, seen from above; `dx` and `dy` from −1 to 1, up is forward. */
function stickPad(ctx: Ctx, x: number, y: number, radius: number, dx: number, dy: number): void {
  disc(ctx, x, y, radius, '#111822');
  ring(ctx, x, y, radius, EDGE, 3);
  stroke(ctx, [x - radius + 14, y, x + radius - 14, y], FAINT, 1.5);
  stroke(ctx, [x, y - radius + 14, x, y + radius - 14], FAINT, 1.5);
  const kx = x + dx * radius * 0.62;
  const ky = y - dy * radius * 0.62;
  stroke(ctx, [x, y, kx, ky], '#56616f', 10);
  disc(ctx, kx, ky, radius * 0.3, '#c3ccd6');
  ring(ctx, kx, ky, radius * 0.3, '#6c7785', 3);
  disc(ctx, kx, ky, radius * 0.12, '#8b949e');
}

/** A controller with two sticks, as a plain grey slab. */
function controller(ctx: Ctx, x: number, y: number, size: number, lx = 0, ly = 0, rx = 0, ry = 0) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size, size);
  box(ctx, -110, -52, 220, 104, 26, '#9aa3ad', '#6c7785', 3);
  box(ctx, -30, -64, 60, 14, 5, '#6c7785');
  stickPad(ctx, -62, 0, 30, lx, ly);
  stickPad(ctx, 62, 0, 30, rx, ry);
  box(ctx, -12, -14, 24, 28, 5, '#7b8590');
  ctx.restore();
}

function ground(ctx: Ctx, y: number): void {
  const fade = ctx.createLinearGradient(0, y, 0, SHEET.height);
  fade.addColorStop(0, '#1d2a36');
  fade.addColorStop(1, '#101720');
  ctx.fillStyle = fade;
  ctx.fillRect(0, y, SHEET.width, SHEET.height - y);
  stroke(ctx, [0, y, SHEET.width, y], '#3d4f60', 3);
}

/** The landing mark, seen from the side: a flat slab with an H over it. */
function pad(ctx: Ctx, x: number, y: number): void {
  box(ctx, x - 90, y - 5, 180, 10, 4, GOLD);
  words(ctx, 'H', x, y + 30, 26, GOLD, 'center', 800);
}

/** A card with a heading; `glow` from 0 to 1 lights its edge. */
function card(ctx: Ctx, x: number, y: number, width: number, height: number, glow = 0): void {
  box(ctx, x, y, width, height, 16, PANEL, glow > 0.02 ? GOLD : EDGE, 2 + glow * 2);
}

// ---- The chapters ----------------------------------------------------------------------

function welcome(ctx: Ctx, t: number): void {
  const bob = Math.sin(t * 1.6) * 10;
  droneTop(ctx, 640, 250 + bob, 1.7, Math.sin(t * 0.5) * 0.25, t * 26);
  ctx.globalAlpha = ramp(t, 0.2, 1.2);
  words(ctx, 'Air 2S Drone Simulator', 640, 440, 54, INK, 'center', 800);
  ctx.globalAlpha = 1;
  const chips = ['Set up', 'Take off', 'Fly', 'Come home'];
  const starts = [4.6, 6.1, 7.2, 8.0];
  chips.forEach((chip, index) => {
    const shown = ramp(t, starts[index] ?? 0, (starts[index] ?? 0) + 0.5);
    ctx.globalAlpha = shown;
    const x = 250 + index * 260;
    box(ctx, x - 105, 520 + (1 - shown) * 16, 210, 62, 31, PANEL, GOLD, 2);
    words(ctx, `${index + 1}`, x - 74, 551 + (1 - shown) * 16, 22, GOLD, 'center', 800);
    words(ctx, chip, x + 12, 551 + (1 - shown) * 16, 24, INK, 'center', 600);
  });
  ctx.globalAlpha = ramp(t, 10.6, 11.4);
  words(ctx, 'Nothing here can break.', 640, 640, 26, DIM, 'center', 500);
  ctx.globalAlpha = 1;
}

function devices(ctx: Ctx, t: number): void {
  const starts = [2.3, 4.4, 7.7, 12.9];
  const ends = [4.4, 7.7, 12.9, 30];
  const names = ['Keyboard', 'Gamepad', 'Flight stick', 'DJI RC-N1'];
  const notes = [
    'Works right away',
    'Press one of its buttons',
    'Press J to set it up',
    'By USB cable',
  ];
  for (let index = 0; index < 4; index += 1) {
    const x = 70 + index * 290;
    const shown = ramp(t, (starts[index] ?? 0) - 0.2, (starts[index] ?? 0) + 0.4);
    const glow = during(t, starts[index] ?? 0, ends[index] ?? 0);
    ctx.globalAlpha = 0.25 + 0.75 * shown;
    card(ctx, x, 190, 270, 360, glow);
    const cx = x + 135;
    const cy = 330;
    if (index === 0) {
      for (let row = 0; row < 3; row += 1) {
        for (let col = 0; col < 6; col += 1) {
          box(
            ctx,
            cx - 99 + col * 34 + row * 6,
            cy - 44 + row * 32,
            28,
            26,
            5,
            '#263140',
            EDGE,
            1.5,
          );
        }
      }
      box(ctx, cx - 60, cy + 54, 120, 24, 5, '#263140', EDGE, 1.5);
    } else if (index === 1) {
      box(ctx, cx - 95, cy - 40, 190, 80, 36, '#8b949e', '#6c7785', 3);
      box(ctx, cx - 95, cy - 4, 52, 74, 22, '#8b949e', '#6c7785', 3);
      box(ctx, cx + 43, cy - 4, 52, 74, 22, '#8b949e', '#6c7785', 3);
      stickPad(ctx, cx - 40, cy + 12, 17, 0, 0);
      stickPad(ctx, cx + 22, cy + 12, 17, 0, 0);
      const pressed = during(t, 5.2, 7.2) > 0.5;
      disc(ctx, cx + 62, cy - 14, 9, pressed ? GOLD : '#3c4654');
      disc(ctx, cx + 44, cy - 26, 7, '#3c4654');
      box(ctx, cx - 72, cy - 22, 26, 9, 3, '#3c4654');
    } else if (index === 2) {
      box(ctx, cx - 70, cy + 44, 140, 26, 8, '#56616f', '#6c7785', 2);
      const sway = Math.sin(t * 1.4) * 0.16 * glow;
      ctx.save();
      ctx.translate(cx, cy + 46);
      ctx.rotate(sway);
      box(ctx, -11, -108, 22, 110, 9, '#8b949e', '#6c7785', 2);
      box(ctx, -17, -128, 34, 44, 12, '#aab4c0', '#6c7785', 2);
      disc(ctx, 0, -112, 6, RED);
      ctx.restore();
      keyCap(ctx, cx + 92, cy - 62, 'J', during(t, 10.3, 12.6), 46);
    } else {
      controller(ctx, cx, cy - 6, 1.02);
      stroke(ctx, [cx, cy + 48, cx, cy + 86, cx + 60, cy + 86], BLUE, 5);
      box(ctx, cx + 60, cy + 76, 30, 20, 4, BLUE);
    }
    words(ctx, names[index] ?? '', cx, 468, 26, INK, 'center', 700);
    words(ctx, notes[index] ?? '', cx, 504, 18, glow > 0.3 ? GOLD : DIM, 'center', 500);
    ctx.globalAlpha = 1;
  }
}

function cable(ctx: Ctx, t: number): void {
  // 1: the real aircraft, switched off.
  const first = during(t, 0, 6.1);
  card(ctx, 60, 170, 330, 300, first);
  words(ctx, '1', 92, 204, 24, GOLD, 'center', 800);
  droneTop(ctx, 225, 320, 1.15, 0, 0);
  const off = ramp(t, 1.6, 2.3);
  ctx.globalAlpha = off;
  box(ctx, 150, 404, 150, 44, 22, RED);
  words(ctx, 'Drone OFF', 225, 427, 22, '#fff', 'center', 800);
  ctx.globalAlpha = 1;

  // 2: the controller, a cable from its bottom edge, the computer.
  const second = during(t, 6.1, 12.6);
  ctx.globalAlpha = 0.3 + 0.7 * ramp(t, 5.9, 6.5);
  card(ctx, 420, 170, 440, 300, second);
  words(ctx, '2', 452, 204, 24, GOLD, 'center', 800);
  controller(ctx, 545, 290, 0.8);
  const lamp = ramp(t, 6.6, 7.2);
  disc(ctx, 545, 264, 5, lamp > 0.5 ? GREEN : '#3c4654');
  // The computer.
  box(ctx, 700, 236, 130, 86, 8, '#263140', EDGE, 3);
  box(ctx, 686, 326, 158, 12, 5, '#56616f');
  const plugged = ramp(t, 8.6, 11.2);
  ctx.save();
  ctx.beginPath();
  ctx.rect(540, 320, 20 + plugged * 250, 120);
  ctx.clip();
  ctx.beginPath();
  ctx.moveTo(545, 332);
  ctx.bezierCurveTo(545, 420, 765, 430, 765, 340);
  ctx.strokeStyle = BLUE;
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.restore();
  words(ctx, 'bottom edge', 545, 444, 17, second > 0.3 ? GOLD : DIM, 'center', 600);
  ctx.globalAlpha = 1;

  // 3: the key and the list of ports.
  const third = during(t, 12.6, 17.8);
  ctx.globalAlpha = 0.3 + 0.7 * ramp(t, 12.4, 13);
  card(ctx, 890, 170, 330, 300, third);
  words(ctx, '3', 922, 204, 24, GOLD, 'center', 800);
  keyCap(ctx, 1055, 236, 'N', during(t, 13.2, 14.4, 0.15));
  const list = ramp(t, 14.4, 15);
  ctx.globalAlpha *= list;
  box(ctx, 915, 296, 280, 150, 10, '#0f151d', EDGE, 2);
  words(ctx, 'Choose a port', 931, 318, 15, DIM, 'left', 500);
  const picked = ramp(t, 16, 16.4);
  box(
    ctx,
    925,
    336,
    260,
    38,
    6,
    picked > 0.5 ? 'rgb(255 209 102 / 22%)' : '#18202b',
    picked > 0.5 ? GOLD : null,
  );
  words(ctx, 'DJI USB VCOM For Protocol', 937, 356, 16, INK, 'left', 600);
  box(ctx, 925, 380, 260, 38, 6, '#18202b');
  words(ctx, 'Another port', 937, 400, 16, DIM, 'left', 500);
  ctx.globalAlpha = 1;

  // The small print below.
  const needs = ramp(t, 17.7, 18.4);
  ctx.globalAlpha = needs;
  box(ctx, 60, 500, 560, 110, 14, PANEL, during(t, 17.8, 24.1) > 0.3 ? GOLD : EDGE);
  words(ctx, 'Needs Chrome or Edge', 90, 536, 23, INK, 'left', 700);
  words(
    ctx,
    'On Windows: the driver that comes with DJI Assistant 2',
    90,
    574,
    18,
    DIM,
    'left',
    500,
  );
  const last = ramp(t, 24, 24.7);
  ctx.globalAlpha = last;
  box(ctx, 660, 500, 560, 110, 14, PANEL, during(t, 24.1, 31) > 0.3 ? GOLD : EDGE);
  keyCap(ctx, 716, 552, 'T', during(t, 27.4, 28.6, 0.15));
  words(ctx, 'Take off with T', 770, 536, 23, INK, 'left', 700);
  words(ctx, 'The buttons are not sent over the cable', 770, 574, 18, DIM, 'left', 500);
  ctx.globalAlpha = 1;
}

/** A stick moved one way and back: out between `from` and `to`, 0 otherwise. */
const push = (time: number, from: number, to: number): number => during(time, from, to, 0.35);

function sticks(ctx: Ctx, t: number): void {
  // What the sticks are told to do.
  const up = push(t, 2.4, 3.5);
  const down = push(t, 3.5, 4.6);
  const turnLeft = push(t, 4.9, 5.9);
  const turnRight = push(t, 5.9, 6.9);
  const forward = push(t, 7.1, 8.3);
  const back = push(t, 8.3, 9.3);
  const slideLeft = push(t, 9.5, 10.4);
  const slideRight = push(t, 10.4, 11.2);
  const lx = turnRight - turnLeft;
  const ly = up - down;
  const rx = slideRight - slideLeft;
  const ry = forward - back;
  const leftLit = during(t, 2.3, 6.95);
  const rightLit = during(t, 6.95, 11.25);

  card(ctx, 60, 150, 330, 430, leftLit);
  card(ctx, 890, 150, 330, 430, rightLit);
  words(ctx, 'Left stick', 225, 186, 24, INK, 'center', 700);
  words(ctx, 'Right stick', 1055, 186, 24, INK, 'center', 700);
  stickPad(ctx, 225, 330, 92, lx, ly);
  stickPad(ctx, 1055, 330, 92, rx, ry);
  const label = (text: string, x: number, y: number, lit: number): void => {
    words(ctx, text, x, y, 19, lit > 0.3 ? GOLD : DIM, 'center', lit > 0.3 ? 700 : 500);
  };
  label('Climb', 225, 222, up);
  label('Descend', 225, 440, down);
  label('Turn left', 122, 466, turnLeft);
  label('Turn right', 328, 466, turnRight);
  label('Forward', 1055, 222, forward);
  label('Back', 1055, 440, back);
  label('Slide left', 952, 466, slideLeft);
  label('Slide right', 1158, 466, slideRight);

  // The aircraft in the middle, from above. Higher is drawn bigger.
  box(ctx, 420, 150, 440, 430, 16, '#101720', EDGE, 2);
  for (let line = 1; line < 6; line += 1) {
    stroke(ctx, [420 + line * 73.3, 152, 420 + line * 73.3, 578], 'rgb(230 237 243 / 6%)', 1);
    stroke(ctx, [422, 150 + line * 71.6, 858, 150 + line * 71.6], 'rgb(230 237 243 / 6%)', 1);
  }
  const size = 1 + 0.32 * ly;
  droneTop(ctx, 640 + rx * 120, 365 - ry * 110, size, lx * 0.9, t * 26);
  const said =
    up > 0.3
      ? 'Climbing'
      : down > 0.3
        ? 'Descending'
        : Math.abs(lx) > 0.3
          ? 'Turning'
          : Math.abs(ry) > 0.3 || Math.abs(rx) > 0.3
            ? 'Moving'
            : 'Hovering';
  words(ctx, said, 640, 552, 20, DIM, 'center', 500);

  // The keys of the keyboard.
  const keys = ramp(t, 11.2, 11.9);
  ctx.globalAlpha = keys;
  const wasd = during(t, 12.4, 14.6, 0.2);
  const arrows = during(t, 15.4, 18, 0.2);
  keyCap(ctx, 225, 500, 'W', wasd, 46);
  keyCap(ctx, 173, 552, 'A', wasd, 46);
  keyCap(ctx, 225, 552, 'S', wasd, 46);
  keyCap(ctx, 277, 552, 'D', wasd, 46);
  keyCap(ctx, 1055, 500, '↑', arrows, 46);
  keyCap(ctx, 1003, 552, '←', arrows, 46);
  keyCap(ctx, 1055, 552, '↓', arrows, 46);
  keyCap(ctx, 1107, 552, '→', arrows, 46);
  ctx.globalAlpha = 1;
}

function takeoff(ctx: Ctx, t: number): void {
  const floor = 520;
  ground(ctx, floor);
  pad(ctx, 640, floor);
  const motors = t > 4.4;
  const climb = ramp(t, 5.2, 7.6);
  const height = climb * 190 + (climb > 0.99 ? Math.sin((t - 7.6) * 1.8) * 4 : 0);
  droneSide(ctx, 640, floor - 26 - height, 1.5, 0, motors ? t * 30 : 0);
  // The height mark.
  ctx.globalAlpha = ramp(t, 5.4, 6.2);
  stroke(ctx, [840, floor, 840, floor - 190], FAINT, 2);
  stroke(ctx, [828, floor - 190, 852, floor - 190], DIM, 2);
  words(ctx, 'about 1 m', 864, floor - 190, 19, DIM, 'left', 500);
  ctx.globalAlpha = 1;

  ctx.globalAlpha = 1 - ramp(t, 3.2, 3.8);
  words(ctx, 'Motors off', 640, 300, 26, DIM, 'center', 500);
  ctx.globalAlpha = 1;

  const key = ramp(t, 3.4, 4);
  ctx.globalAlpha = key;
  keyCap(ctx, 300, 300, 'T', during(t, 4, 5, 0.15), 70);
  words(ctx, 'Take off', 300, 356, 20, DIM, 'center', 500);
  ctx.globalAlpha = 1;

  // Hands off: both sticks in the middle.
  const hands = ramp(t, 8.8, 9.5);
  ctx.globalAlpha = hands;
  stickPad(ctx, 1030, 250, 44, 0, 0);
  stickPad(ctx, 1140, 250, 44, 0, 0);
  words(ctx, 'Hands off: it stays put', 1085, 330, 20, GOLD, 'center', 600);
  ctx.globalAlpha = 1;

  // The line at the bottom of the screen.
  const line = ramp(t, 12.1, 12.8);
  ctx.globalAlpha = line;
  const pulse = 0.5 + 0.5 * Math.sin(t * 5);
  box(ctx, 330, 612, 620, 54, 27, 'rgb(13 17 23 / 85%)', GOLD, 2 + pulse * 2);
  words(ctx, 'Hovering · T lands · H comes home', 640, 640, 21, INK, 'center', 600);
  ctx.globalAlpha = 1;
}

function flying(ctx: Ctx, t: number): void {
  const floor = 330;
  ground(ctx, floor);
  // A push forward, then nothing: the aircraft goes, then brakes by itself.
  const stick = push(t, 1.8, 3.8);
  const speed = ramp(t, 1.9, 3) * (1 - ramp(t, 3.8, 5.4));
  const brake = during(t, 3.8, 5.4, 0.5);
  const x = 250 + (ramp(t, 1.9, 3) * 0.28 + ramp(t, 2.6, 5.4) * 0.72) * 520;
  droneSide(ctx, x, floor - 120 + Math.sin(t * 1.8) * 3, 1.2, speed * 0.3 - brake * 0.16, t * 30);
  stickPad(ctx, 1090, 190, 60, 0, stick);
  words(ctx, 'Right stick', 1090, 274, 18, DIM, 'center', 500);
  ctx.globalAlpha = during(t, 3.9, 6);
  words(ctx, 'It brakes by itself', x, floor - 200, 20, GOLD, 'center', 600);
  ctx.globalAlpha = 1;

  // The three flight modes.
  const names = ['Cine', 'Normal', 'Sport'];
  const notes = ['Slow and smooth', 'The everyday one', 'Fast · sensors off'];
  const starts = [8.1, 10.6, 12.5];
  const ends = [10.6, 12.5, 16.6];
  const lengths = [0.3, 0.62, 1];
  const shown = ramp(t, 6.1, 6.9);
  for (let index = 0; index < 3; index += 1) {
    const cx = 250 + index * 390;
    const glow = during(t, starts[index] ?? 0, ends[index] ?? 0);
    ctx.globalAlpha = shown;
    card(ctx, cx - 170, 400, 340, 230, glow);
    keyCap(
      ctx,
      cx - 116,
      452,
      `${index + 1}`,
      during(t, 16.9 + index * 0.6, 17.5 + index * 0.6, 0.12),
      50,
    );
    words(ctx, names[index] ?? '', cx - 70, 452, 30, INK, 'left', 800);
    words(
      ctx,
      notes[index] ?? '',
      cx - 140,
      520,
      19,
      index === 2 && glow > 0.3 ? RED : DIM,
      'left',
      500,
    );
    box(ctx, cx - 140, 560, 280, 16, 8, '#0f151d');
    const fill = ramp(t, (starts[index] ?? 0) - 0.2, (starts[index] ?? 0) + 0.9);
    box(
      ctx,
      cx - 140,
      560,
      Math.max(16, 280 * (lengths[index] ?? 0) * fill),
      16,
      8,
      index === 2 ? RED : index === 1 ? GOLD : GREEN,
    );
    words(ctx, 'Speed', cx - 140, 598, 15, DIM, 'left', 500);
  }
  ctx.globalAlpha = 1;
}

function camera(ctx: Ctx, t: number): void {
  // The tilt: from level down to straight down and back up.
  const tilt = -(ramp(t, 1.2, 3.4) - ramp(t, 3.6, 4.8) * 0.75) * (Math.PI / 2);
  card(ctx, 60, 150, 520, 300, during(t, 0, 4.9));
  droneSide(ctx, 250, 250, 1.5, 0, t * 30, tilt);
  ctx.save();
  ctx.beginPath();
  ctx.rect(62, 152, 516, 296);
  ctx.clip();
  ctx.translate(301, 271);
  ctx.rotate(-tilt);
  const beam = ctx.createLinearGradient(0, 0, 230, 0);
  beam.addColorStop(0, 'rgb(88 166 255 / 50%)');
  beam.addColorStop(1, 'rgb(88 166 255 / 0%)');
  ctx.beginPath();
  ctx.moveTo(14, 0);
  ctx.lineTo(230, -58);
  ctx.lineTo(230, 58);
  ctx.closePath();
  ctx.fillStyle = beam;
  ctx.fill();
  ctx.restore();
  keyCap(ctx, 110, 400, 'R', during(t, 3.6, 4.8, 0.15), 46);
  words(ctx, 'up', 144, 400, 18, DIM, 'left', 500);
  keyCap(ctx, 220, 400, 'F', during(t, 1.2, 3.4, 0.15), 46);
  words(ctx, 'down', 254, 400, 18, DIM, 'left', 500);

  // The three views.
  const views = ['From behind', 'Its camera', 'Free'];
  const starts = [7.2, 8.6, 9.8];
  const ends = [8.6, 9.8, 10.9];
  ctx.globalAlpha = 0.3 + 0.7 * ramp(t, 4.8, 5.5);
  card(ctx, 620, 150, 600, 300, during(t, 4.9, 10.9));
  keyCap(ctx, 670, 200, 'V', during(t, 5, 6, 0.15), 46);
  words(ctx, 'changes the view', 706, 200, 20, DIM, 'left', 500);
  for (let index = 0; index < 3; index += 1) {
    const x = 644 + index * 190;
    const glow = during(t, starts[index] ?? 0, ends[index] ?? 0);
    box(ctx, x, 244, 172, 110, 8, '#243a52', glow > 0.3 ? GOLD : EDGE, 2 + glow * 2);
    ctx.save();
    ctx.beginPath();
    ctx.rect(x + 2, 246, 168, 106);
    ctx.clip();
    ctx.fillStyle = '#2d4a2f';
    ctx.fillRect(x, 244 + (index === 1 ? 74 : 62), 172, 60);
    if (index === 0) {
      droneTop(ctx, x + 86, 316, 0.5, 0, t * 26);
    } else if (index === 2) {
      droneSide(ctx, x + 96, 290, 0.5, 0, t * 30);
    } else {
      stroke(ctx, [x + 76, 299, x + 96, 299], 'rgb(230 237 243 / 70%)', 2);
      stroke(ctx, [x + 86, 289, x + 86, 309], 'rgb(230 237 243 / 70%)', 2);
    }
    ctx.restore();
    words(ctx, views[index] ?? '', x + 86, 382, 18, glow > 0.3 ? GOLD : DIM, 'center', 600);
  }
  ctx.globalAlpha = 1;

  // Photo and video.
  ctx.globalAlpha = 0.3 + 0.7 * ramp(t, 10.7, 11.4);
  card(ctx, 60, 480, 1160, 150, during(t, 10.9, 18.5));
  keyCap(ctx, 130, 555, 'B', during(t, 11.1, 12.2, 0.15));
  box(ctx, 190, 527, 70, 54, 10, '#263140', EDGE, 2);
  ring(ctx, 225, 556, 15, INK, 3);
  words(ctx, 'Photo', 282, 555, 24, INK, 'left', 700);
  const flash = during(t, 11.5, 12, 0.2);
  if (flash > 0) {
    ctx.fillStyle = `rgb(255 255 255 / ${flash * 0.18})`;
    ctx.fillRect(0, 0, SHEET.width, SHEET.height);
  }
  keyCap(ctx, 500, 555, 'C', during(t, 13.2, 14.3, 0.15));
  const blink = t > 13.6 && Math.floor(t * 2) % 2 === 0;
  disc(ctx, 580, 555, 13, blink ? RED : '#5a2a2a');
  words(ctx, 'Video', 610, 555, 24, INK, 'left', 700);
  ctx.globalAlpha = ramp(t, 14.9, 15.6);
  box(ctx, 840, 520, 54, 70, 6, '#263140', EDGE, 2);
  box(ctx, 912, 520, 54, 70, 6, '#263140', EDGE, 2);
  words(ctx, 'JPG', 867, 556, 15, DIM, 'center', 700);
  words(ctx, 'MP4', 939, 556, 15, DIM, 'center', 700);
  words(ctx, 'Saved as files', 990, 555, 22, GOLD, 'left', 600);
  ctx.globalAlpha = 1;
}

function home(ctx: Ctx, t: number): void {
  const floor = 520;
  ground(ctx, floor);
  const padX = 1030;
  pad(ctx, padX, floor);
  // The way home: up, across, down. Then once more by hand.
  const far = 250;
  const low = floor - 150;
  const high = floor - 330;
  const up = ramp(t, 2.5, 3.6);
  const across = ramp(t, 3.6, 5.6);
  const down = ramp(t, 5.6, 7.3);
  let x = far + across * (padX - far);
  let y = low - up * (low - high) + down * (floor - 26 - high);
  let lean = during(t, 3.7, 5.5, 0.5) * 0.22;
  let flies = t < 7.3;
  if (t >= 7.7) {
    const again = ramp(t, 7.9, 9.4);
    const land = ramp(t, 10, 11.2);
    x = 720 + again * (padX - 720);
    y = low + land * (floor - 26 - low);
    lean = during(t, 7.9, 9.4, 0.5) * 0.2;
    flies = t < 11.2;
  }
  stroke(ctx, [far, low, far, high, padX, high, padX, floor - 30], 'rgb(255 209 102 / 35%)', 3);
  droneSide(ctx, x, y + (flies ? Math.sin(t * 1.8) * 3 : 0), 1.2, lean, flies ? t * 30 : 0);

  keyCap(ctx, 420, 300, 'H', during(t, 1, 2.2, 0.15), 70);
  words(ctx, 'Return to home', 420, 358, 20, during(t, 0, 7.6) > 0.3 ? GOLD : DIM, 'center', 600);
  ctx.globalAlpha = ramp(t, 7.6, 8.2);
  keyCap(ctx, 580, 300, 'T', during(t, 9.7, 10.9, 0.15), 70);
  words(ctx, 'Land', 580, 358, 20, during(t, 7.6, 11.3) > 0.3 ? GOLD : DIM, 'center', 600);
  ctx.globalAlpha = 1;

  // The battery.
  const shown = ramp(t, 11.2, 11.9);
  ctx.globalAlpha = shown;
  const charge = 1 - ramp(t, 11.8, 15) * 0.82;
  const colour = charge > 0.5 ? GREEN : charge > 0.25 ? GOLD : RED;
  box(ctx, 480, 590, 320, 76, 12, '#0f151d', EDGE, 3);
  box(ctx, 800, 612, 14, 32, 4, EDGE);
  box(ctx, 488, 598, Math.max(12, 304 * charge), 60, 7, colour);
  words(ctx, `${Math.round(charge * 100)} %`, 640, 629, 26, '#fff', 'center', 800);
  ctx.globalAlpha = ramp(t, 13.4, 14.2);
  arrow(ctx, 880, 628, 1010, 628, GOLD);
  words(ctx, 'comes home by itself', 1030, 628, 21, GOLD, 'left', 600);
  ctx.globalAlpha = 1;
}

function more(ctx: Ctx, t: number): void {
  // Six places.
  const places = ['Test Field', 'Hills', 'Mountains', 'Ocean', 'Beach', 'City'];
  const tints = ['#3d5a40', '#55773f', '#6e7f93', '#255f8a', '#c9a86a', '#39465e'];
  const lit = during(t, 2, 6);
  for (let index = 0; index < 6; index += 1) {
    const shown = ramp(t, 2.1 + index * 0.28, 2.6 + index * 0.28);
    ctx.globalAlpha = shown;
    const x = 70 + index * 195;
    const y = 150 + (1 - shown) * 18;
    box(ctx, x, y, 175, 130, 12, tints[index] ?? PANEL, lit > 0.3 ? GOLD : EDGE, 2);
    const sky = ctx.createLinearGradient(0, y, 0, y + 70);
    sky.addColorStop(0, index === 5 ? '#0b1020' : '#7fb2e0');
    sky.addColorStop(1, index === 5 ? '#1c2540' : '#cfe3f3');
    ctx.fillStyle = sky;
    ctx.beginPath();
    ctx.roundRect(x + 2, y + 2, 171, 68, [10, 10, 0, 0]);
    ctx.fill();
    if (index === 2) {
      ctx.beginPath();
      ctx.moveTo(x + 20, y + 70);
      ctx.lineTo(x + 70, y + 18);
      ctx.lineTo(x + 100, y + 48);
      ctx.lineTo(x + 124, y + 28);
      ctx.lineTo(x + 160, y + 70);
      ctx.closePath();
      ctx.fillStyle = '#8fa0b3';
      ctx.fill();
    } else if (index === 5) {
      for (let tower = 0; tower < 6; tower += 1) {
        const h = 22 + ((tower * 37) % 34);
        box(ctx, x + 18 + tower * 24, y + 70 - h, 18, h, 2, '#27314a');
        disc(ctx, x + 27 + tower * 24, y + 76 - h, 2, GOLD);
      }
    }
    words(ctx, places[index] ?? '', x + 87, y + 101, 19, '#fff', 'center', 700);
  }
  ctx.globalAlpha = 1;

  // Any time of day, any weather.
  const day = ramp(t, 5.8, 6.5);
  ctx.globalAlpha = day;
  card(ctx, 70, 320, 550, 190, during(t, 6, 8.5));
  const along = ((t - 6) * 0.22) % 1;
  const sx = 110 + along * 470;
  const sy = 470 - Math.sin(along * Math.PI) * 110;
  ctx.beginPath();
  ctx.arc(345, 470, 235, Math.PI, 0);
  ctx.strokeStyle = FAINT;
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 8]);
  ctx.stroke();
  ctx.setLineDash([]);
  disc(ctx, sx, sy, 20, along < 0.82 ? GOLD : '#cfd8e3');
  stroke(ctx, [100, 470, 590, 470], EDGE, 2);
  const cloud = (cx: number, cy: number): void => {
    disc(ctx, cx, cy, 16, '#aab4c0');
    disc(ctx, cx + 18, cy - 8, 20, '#aab4c0');
    disc(ctx, cx + 40, cy, 16, '#aab4c0');
    box(ctx, cx - 4, cy, 48, 16, 8, '#aab4c0');
  };
  ctx.globalAlpha = day * ramp(t, 7.1, 7.8);
  cloud(400, 380);
  cloud(480, 410);
  ctx.globalAlpha = 1;

  // Missions with a score.
  const score = ramp(t, 8.4, 9.1);
  ctx.globalAlpha = score;
  card(ctx, 660, 320, 550, 190, during(t, 8.56, 11.2));
  words(ctx, '6 training missions', 690, 366, 26, INK, 'left', 700);
  for (let star = 0; star < 3; star += 1) {
    const on = ramp(t, 9.4 + star * 0.4, 9.7 + star * 0.4);
    words(ctx, '★', 720 + star * 70, 444, 60, on > 0.5 ? GOLD : EDGE, 'center', 700);
  }
  words(ctx, `${Math.round(ramp(t, 9.4, 10.8) * 940)}`, 1010, 444, 54, INK, 'center', 800);
  words(ctx, 'score', 1110, 452, 20, DIM, 'left', 500);
  ctx.globalAlpha = 1;

  // Settings, and the way out of the film.
  ctx.globalAlpha = ramp(t, 11.1, 11.8);
  keyCap(ctx, 150, 600, 'Esc', during(t, 11.3, 12.5, 0.15), 86);
  words(ctx, 'Settings, any time', 216, 600, 22, DIM, 'left', 500);
  ctx.globalAlpha = ramp(t, 13.6, 14.3);
  const pulse = 0.5 + 0.5 * Math.sin(t * 4.5);
  box(ctx, 800 - pulse * 6, 562 - pulse * 4, 400 + pulse * 12, 76 + pulse * 8, 40, GOLD);
  words(ctx, 'Fly', 1000, 601, 34, '#0d1117', 'center', 800);
  ctx.globalAlpha = 1;
}

const SCENES: Readonly<Record<ChapterId, (ctx: Ctx, time: number) => void>> = {
  welcome,
  devices,
  cable,
  sticks,
  takeoff,
  flying,
  camera,
  home,
  more,
};

/**
 * Draws one moment of the film over the whole canvas.
 * @param chapter the number of the chapter, from 0
 * @param time seconds into the chapter
 */
export function drawFilm(ctx: Ctx, width: number, height: number, chapter: number, time: number) {
  const found = FILM[Math.min(Math.max(chapter, 0), FILM.length - 1)];
  if (!found) {
    return;
  }
  ctx.save();
  ctx.setTransform(width / SHEET.width, 0, 0, height / SHEET.height, 0, 0);
  ctx.globalAlpha = 1;
  const back = ctx.createLinearGradient(0, 0, 0, SHEET.height);
  back.addColorStop(0, '#0f1622');
  back.addColorStop(1, '#0b0f15');
  ctx.fillStyle = back;
  ctx.fillRect(0, 0, SHEET.width, SHEET.height);

  SCENES[found.id](ctx, time);

  // The heading, with the number of the chapter.
  ctx.globalAlpha = 1;
  box(ctx, 60, 56, 46, 46, 23, GOLD);
  words(ctx, `${chapter + 1}`, 83, 80, 24, '#0d1117', 'center', 800);
  words(ctx, found.title, 122, 80, 32, INK, 'left', 700);
  words(ctx, `${chapter + 1} of ${FILM.length}`, 1220, 80, 18, GREY, 'right', 500);
  // A chapter comes in from the dark.
  const veil = 1 - ramp(time, 0, 0.35);
  if (veil > 0) {
    ctx.fillStyle = `rgb(11 15 21 / ${veil})`;
    ctx.fillRect(0, 0, SHEET.width, SHEET.height);
  }
  ctx.restore();
}
