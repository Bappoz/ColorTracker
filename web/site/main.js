// A página filma (ou simula) e desenha por cima. Quem decide é o pipeline em
// C++, o mesmo que roda no Raspberry Pi do robô.

const W = 320;
const H = 240;
// Mesma ordem de EcvField, em web/ecv_web.hpp.
const FIELDS = ["state", "x", "y", "boxX", "boxY", "boxW", "boxH", "roiX", "roiY", "roiW", "roiH", "area", "left", "right", "hueMin", "hueMax", "satMin", "valMin"];
const SEARCHING = 0;
const TRACKING = 1;
const COASTING = 2;

const TEXT = {
  pt: {
    title: "Os olhos do robô de sumô",
    heading: "Os olhos do robô de sumô",
    lead: "Este é o código C++ que faz um robô de sumô achar o oponente pela cor. Ele não usa OpenCV nem reserva memória enquanto roda, para caber num microcontrolador.",
    code: "Código no GitHub",
    language: "English",
    hint: "Toque numa cor para o robô seguir. Arraste as peças.",
    camera: "Usar minha câmera",
    arena: "Voltar para a arena",
    privacy: "A imagem não sai do seu aparelho.",
    tape: "Últimos 10 segundos: a linha é a distância do alvo até o centro. Ela fica tracejada quando o robô está prevendo.",
    mask: "O que sobra depois do filtro de cor",
    left: "roda esquerda",
    right: "roda direita",
    roi: "Olhar só em volta do alvo",
    looked: "Parte da imagem examinada:",
    time: "Tempo por quadro:",
    area: "Ignorar manchas pequenas",
    picture: "Imagem da câmera do robô, com o alvo marcado. Toque numa cor para trocar o alvo.",
    states: ["Procurando", "Seguindo", "Prevendo"],
    meanings: [
      "Nenhuma mancha dessa cor. O robô gira no lugar até achar uma.",
      "A maior mancha da cor escolhida é o alvo. As rodas viram o robô para ela.",
      "O alvo sumiu. Por 0,4 segundo o robô vai para onde ele deveria estar, pela velocidade que tinha.",
    ],
    gray: "Aí não há cor suficiente. Toque em algo mais colorido.",
    denied: "Não consegui abrir a câmera: ",
    failed: "Este navegador não conseguiu iniciar o programa: ",
  },
  en: {
    title: "The eyes of a sumo robot",
    heading: "The eyes of a sumo robot",
    lead: "This is the C++ code that lets a sumo robot find its opponent by color. It uses no OpenCV and reserves no memory while running, so that it fits in a microcontroller.",
    code: "Code on GitHub",
    language: "Português",
    hint: "Touch a color for the robot to follow. Drag the pieces.",
    camera: "Use my camera",
    arena: "Back to the arena",
    privacy: "The picture never leaves your device.",
    tape: "Last 10 seconds: the line is how far the target is from the center. It is dashed while the robot is predicting.",
    mask: "What is left after the color filter",
    left: "left wheel",
    right: "right wheel",
    roi: "Look only around the target",
    looked: "Share of the picture examined:",
    time: "Time per frame:",
    area: "Ignore small patches",
    picture: "The robot's camera picture with the target marked. Touch a color to change the target.",
    states: ["Searching", "Following", "Predicting"],
    meanings: [
      "No patch of that color. The robot spins in place until it finds one.",
      "The largest patch of the chosen color is the target. The wheels turn the robot towards it.",
      "The target is gone. For 0.4 seconds the robot heads for where it should be, given the speed it had.",
    ],
    gray: "There is not enough color there. Touch something more colorful.",
    denied: "I could not open the camera: ",
    failed: "This browser could not start the program: ",
  },
};

const $ = (id) => document.getElementById(id);
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const query = new URLSearchParams(location.search);
let language = query.get("lang") ?? (navigator.language.startsWith("pt") ? "pt" : "en");
if (!TEXT[language]) language = "en";

// O quadro que o robô recebe, sempre 320 x 240.
const sensor = Object.assign(document.createElement("canvas"), { width: W, height: H });
const lens = sensor.getContext("2d", { willReadFrequently: true });

let robot; // funções exportadas pelo módulo
let seen = {}; // último resultado
let video; // elemento de vídeo quando a câmera está ligada
let mirrored = false;
let last = 0;
let costs = [];
let shares = [];
let targetColor = "#ff6b5c";
const trail = [];
const tape = [];

// --- arena -------------------------------------------------------------------

const pieces = [
  { color: [214, 48, 40], size: 40, path: [0.62, 0.43, 0], x: 0, y: 0 },
  { color: [38, 104, 214], size: 36, path: [0.31, 0.5, 2.1], x: 0, y: 0 },
  { color: [236, 178, 32], size: 34, path: [0.45, 0.27, 4.0], x: 0, y: 0 },
];
const POST = { x: 128, w: 74 };
let clock = 0;
let held = null;
let wanted = null; // peça pedida pelo teclado, esperando aparecer

const noise = new Int8Array(65536).map(() => (Math.random() - 0.5) * 16);

function drawArena(dt) {
  if (!calm.matches) clock += dt;
  lens.fillStyle = "#8a6b48";
  lens.fillRect(0, 0, W, H);
  lens.beginPath();
  lens.ellipse(W / 2, H / 2 + 6, 152, 108, 0, 0, Math.PI * 2);
  lens.fillStyle = "#2a2928";
  lens.fill();
  lens.lineWidth = 7;
  lens.strokeStyle = "#e9e6df";
  lens.stroke();

  for (const piece of pieces) {
    if (piece !== held && !piece.placed) {
      const [a, b, phase] = piece.path;
      piece.x = W / 2 + Math.sin(clock * a * 2 + phase) * 118;
      piece.y = H / 2 + 10 + Math.sin(clock * b * 2 + phase * 1.7) * 68;
    }
    const { x, y, size, color } = piece;
    const [left, top] = [x - size / 2, y - size / 2];
    lens.fillStyle = "rgb(0 0 0 / .35)";
    lens.fillRect(left + 4, top + 6, size, size);
    lens.fillStyle = `rgb(${color})`;
    lens.fillRect(left, top, size, size);
    lens.fillStyle = `rgb(${color.map((c) => Math.min(255, c * 1.16 + 8))})`;
    lens.fillRect(left, top, size, size * 0.3);
  }
  // Um poste na frente de tudo: é aqui que o alvo some.
  lens.fillStyle = "#6f7378";
  lens.fillRect(POST.x, 0, POST.w, H);
  lens.fillStyle = "#83878c";
  lens.fillRect(POST.x, 0, 9, H);

  // Ruído de sensor, para o filtro não ter vida fácil.
  const image = lens.getImageData(0, 0, W, H);
  let n = (Math.random() * 65536) | 0;
  for (let i = 0; i < image.data.length; i += 4) {
    const jitter = noise[n = (n + 1) & 65535];
    image.data[i] += jitter;
    image.data[i + 1] += jitter;
    image.data[i + 2] += jitter;
  }
  lens.putImageData(image, 0, 0);
  return image;
}

function drawCamera() {
  const scale = Math.max(W / video.videoWidth, H / video.videoHeight);
  const [w, h] = [video.videoWidth * scale, video.videoHeight * scale];
  lens.save();
  if (mirrored) {
    lens.translate(W, 0);
    lens.scale(-1, 1);
  }
  lens.drawImage(video, (W - w) / 2, (H - h) / 2, w, h);
  lens.restore();
  return lens.getImageData(0, 0, W, H);
}

// --- robô --------------------------------------------------------------------

function memory(pointer) {
  return new Uint8ClampedArray(robot.memory.buffer, pointer, W * H * 4);
}

function think(image, dt) {
  memory(robot.ecv_frame()).set(image.data);
  const before = performance.now();
  robot.ecv_process(dt);
  costs.push(performance.now() - before);
  seen = Object.fromEntries(FIELDS.map((name, i) => [name, robot.ecv_value(i)]));
  shares.push((seen.roiW * seen.roiH) / (W * H));

  if (seen.state !== SEARCHING) trail.push([seen.x, seen.y, seen.state]);
  if (trail.length > 36 || (seen.state === SEARCHING && trail.length)) trail.shift();
  tape.push([(performance.now()), seen.state, seen.x]);
  while (tape.length && tape[0][0] < performance.now() - 10_000) tape.shift();
}

function pick(x, y) {
  if (!robot.ecv_pick(Math.round(x), Math.round(y))) {
    $("message").textContent = TEXT[language].gray;
    return;
  }
  $("message").textContent = "";
  trail.length = 0;
  targetColor = readable(calibratedColor());
  document.documentElement.style.setProperty("--target", targetColor);
}

/** O meio da faixa de matiz que o robô acabou de medir, em cor viva. */
function calibratedColor() {
  const [from, to] = ["hueMin", "hueMax"].map((name) => robot.ecv_value(FIELDS.indexOf(name)));
  const hue = ((from + (((to - from + 180) % 180) / 2)) % 180) * 2;
  const channel = (n) => {
    const k = (n + hue / 60) % 6;
    return 225 * (1 - 0.8 * Math.max(0, Math.min(k, 4 - k, 1)));
  };
  return [channel(5), channel(3), channel(1)];
}

/** A mesma cor, clara o bastante para virar texto sobre o fundo da página. */
function readable(rgb) {
  const light = (c) => (c / 255) ** 2.2;
  let mix = rgb;
  for (let step = 0; step < 12; step++) {
    const luminance = 0.2126 * light(mix[0]) + 0.7152 * light(mix[1]) + 0.0722 * light(mix[2]);
    if (luminance > 0.29) break;
    mix = mix.map((c) => c + (255 - c) * 0.12);
  }
  return `rgb(${mix.map(Math.round)})`;
}

// --- desenho -------------------------------------------------------------------

function fit(canvas) {
  const box = canvas.getBoundingClientRect();
  const ratio = Math.min(devicePixelRatio, 2);
  const [w, h] = [Math.max(1, Math.round(box.width * ratio)), Math.max(1, Math.round(box.height * ratio))];
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  return [canvas.getContext("2d"), w, h, ratio];
}

/** Pixels do canvas para cada pixel do quadro. */
const placement = (w) => w / W;

function drawPicture() {
  const [g, w, h, ratio] = fit($("picture"));
  const scale = placement(w);
  g.clearRect(0, 0, w, h);
  g.imageSmoothingEnabled = true;
  g.drawImage(sensor, 0, 0, W * scale, H * scale);
  g.save();
  g.scale(scale, scale);
  const line = (ratio * 2) / scale;
  g.lineWidth = line;

  if (seen.roiW < W || seen.roiH < H) {
    // Escurece o que o robô nem olhou.
    g.fillStyle = "rgb(16 17 18 / .5)";
    g.beginPath();
    g.rect(0, 0, W, H);
    g.rect(seen.roiX, seen.roiY, seen.roiW, seen.roiH);
    g.fill("evenodd");
  }
  if (trail.length > 1) {
    g.strokeStyle = targetColor;
    g.lineWidth = line * 1.4;
    g.beginPath();
    trail.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.stroke();
  }
  if (seen.state === TRACKING) {
    g.strokeStyle = "#ece8df";
    g.lineWidth = line;
    g.strokeRect(seen.boxX, seen.boxY, seen.boxW, seen.boxH);
  }
  if (seen.state !== SEARCHING) {
    // Cruz cheia: medido. Círculo tracejado: só previsão.
    g.strokeStyle = "#ece8df";
    g.lineWidth = line * 1.5;
    g.beginPath();
    if (seen.state === COASTING) {
      g.setLineDash([4, 3]);
      g.arc(seen.x, seen.y, 17, 0, Math.PI * 2);
    } else {
      g.moveTo(seen.x - 7, seen.y);
      g.lineTo(seen.x + 7, seen.y);
      g.moveTo(seen.x, seen.y - 7);
      g.lineTo(seen.x, seen.y + 7);
    }
    g.stroke();
  }
  g.restore();
}

function drawMask() {
  const canvas = $("mask");
  if (canvas.width !== W) {
    canvas.width = W;
    canvas.height = H;
  }
  const g = canvas.getContext("2d");
  g.putImageData(new ImageData(memory(robot.ecv_mask()), W, H), 0, 0);
  // A máscara vem branca; o recorte pinta só onde ela existe.
  g.globalCompositeOperation = "source-in";
  g.fillStyle = targetColor;
  g.fillRect(0, 0, W, H);
  g.globalCompositeOperation = "source-over";
  g.lineWidth = 2;
  g.strokeStyle = "rgb(236 232 223 / .6)";
  g.strokeRect(seen.roiX + 1, seen.roiY + 1, seen.roiW - 2, seen.roiH - 2);
}

function drawTape(now) {
  const [g, w, h, ratio] = fit($("tape"));
  g.clearRect(0, 0, w, h);
  g.fillStyle = "#474b50";
  g.fillRect(0, h / 2, w, ratio);
  g.lineWidth = ratio * 2.5;
  g.strokeStyle = targetColor;
  const at = ([time, , x]) => [w - ((now - time) / 10_000) * w, h / 2 + ((x - W / 2) / (W / 2)) * (h / 2 - 4 * ratio)];
  let i = 0;
  while (i < tape.length) {
    const state = tape[i][1];
    let end = i;
    while (end + 1 < tape.length && tape[end + 1][1] === state) end++;
    if (state !== SEARCHING) {
      g.setLineDash(state === COASTING ? [4 * ratio, 4 * ratio] : []);
      g.beginPath();
      // Começa no ponto anterior para o traço não ter buracos.
      for (let k = i && tape[i - 1][1] !== SEARCHING ? i - 1 : i; k <= end; k++) g.lineTo(...at(tape[k]));
      g.stroke();
    }
    i = end + 1;
  }
}

const roll = { left: 0, right: 0 };
function drawRobot(dt) {
  for (const side of ["left", "right"]) {
    const speed = seen[side];
    // Para a frente, a parte de cima da roda corre para longe de quem olha.
    if (!calm.matches) roll[side] = (((roll[side] - speed * 90 * dt) % 12) + 12) % 12;
    $(side).firstElementChild.style.transform = `translateY(${roll[side] - 6}px)`;
  }
}

let shown = -1;
let pending = 0;
function drawText(now) {
  // Um estado de um quadro só piscaria na tela.
  if (seen.state !== shown && now - pending > 160) {
    shown = seen.state;
    pending = now;
    $("state").textContent = TEXT[language].states[shown];
    $("meaning").textContent = TEXT[language].meanings[shown];
  }
  if (costs.length < 20) return;
  const locale = language === "pt" ? "pt-BR" : "en";
  const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;
  const percent = (value) => `${Math.round(value * 100)}%`;
  $("time").textContent = `${mean(costs).toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ms`;
  $("looked").textContent = percent(mean(shares));
  $("left-value").textContent = percent(seen.left);
  $("right-value").textContent = percent(seen.right);
  costs = [];
  shares = [];
}

function step(now) {
  requestAnimationFrame(step);
  const dt = Math.min((now - last) / 1000, 0.25);
  // Telas de 120 Hz ou mais não precisam de um quadro da câmera por atualização.
  if (dt < 0.012 || (video && video.readyState < 2)) return;
  last = now;
  think(video ? drawCamera() : drawArena(dt), dt);
  if (wanted && !(wanted.x > POST.x - 12 && wanted.x < POST.x + POST.w + 12)) {
    pick(wanted.x, wanted.y);
    wanted = null;
  }
  drawPicture();
  drawMask();
  drawTape(performance.now());
  drawRobot(dt);
  drawText(now);
}

// --- página --------------------------------------------------------------------

function translate() {
  const text = TEXT[language];
  document.documentElement.lang = language === "pt" ? "pt-BR" : "en";
  document.title = text.title;
  document.querySelectorAll("[data-t]").forEach((node) => { node.textContent = text[node.dataset.t]; });
  $("language").textContent = text.language;
  $("language").lang = language === "pt" ? "en" : "pt-BR";
  $("camera").textContent = video ? text.arena : text.camera;
  $("picture").setAttribute("aria-label", text.picture);
  $("mask").setAttribute("aria-label", text.mask);
  $("tape").setAttribute("aria-label", text.tape);
  $("message").textContent = "";
  shown = -1;
  pending = 0;
}

function toFrame(event) {
  const canvas = $("picture");
  const box = canvas.getBoundingClientRect();
  const scale = placement(box.width);
  return [(event.clientX - box.left) / scale, (event.clientY - box.top) / scale];
}

async function toggleCamera() {
  const button = $("camera");
  if (video) {
    video.srcObject.getTracks().forEach((track) => track.stop());
    video = undefined;
  } else {
    button.disabled = true;
    try {
      if (!navigator.mediaDevices) throw new Error("HTTPS");
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: { ideal: "environment" } },
      });
      const element = Object.assign(document.createElement("video"), { srcObject: stream, muted: true, playsInline: true });
      await element.play();
      const [track] = stream.getVideoTracks();
      mirrored = track.getSettings().facingMode !== "environment";
      track.addEventListener("ended", () => { if (video === element) toggleCamera(); });
      video = element;
    } catch (error) {
      button.disabled = false;
      $("message").textContent = TEXT[language].denied + (error.message || error.name);
      return;
    }
    button.disabled = false;
  }
  trail.length = tape.length = 0;
  translate();
}

function configure() {
  robot.ecv_configure($("roi").checked ? 1 : 0, Number($("area").value));
  costs = [];
  shares = [];
}

function listen() {
  const canvas = $("picture");
  canvas.addEventListener("pointerdown", (event) => {
    const [x, y] = toFrame(event);
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    if (!video) {
      held = pieces.findLast((p) => Math.abs(p.x - x) < p.size / 2 && Math.abs(p.y - y) < p.size / 2 && !(x > POST.x && x < POST.x + POST.w)) ?? null;
      if (held) canvas.setPointerCapture(event.pointerId);
    }
    pick(x, y);
  });
  canvas.addEventListener("pointermove", (event) => {
    if (!held) return;
    const [x, y] = toFrame(event);
    held.placed = true;
    held.x = Math.min(Math.max(x, 0), W);
    held.y = Math.min(Math.max(y, 0), H);
  });
  for (const name of ["pointerup", "pointercancel"]) canvas.addEventListener(name, () => { held = null; });
  // Pelo teclado: 1, 2 e 3 escolhem as peças da arena, as setas movem a última.
  let chosen = pieces[0];
  canvas.addEventListener("keydown", (event) => {
    if (video) return;
    if (pieces[event.key - 1]) {
      wanted = chosen = pieces[event.key - 1];
    }
    const move = { ArrowLeft: [-8, 0], ArrowRight: [8, 0], ArrowUp: [0, -8], ArrowDown: [0, 8] }[event.key];
    if (!move) return;
    event.preventDefault();
    chosen.placed = true;
    chosen.x = Math.min(Math.max(chosen.x + move[0], 0), W);
    chosen.y = Math.min(Math.max(chosen.y + move[1], 0), H);
  });
  $("camera").addEventListener("click", toggleCamera);
  $("roi").addEventListener("change", configure);
  $("area").addEventListener("input", configure);
  $("language").addEventListener("click", () => {
    language = language === "pt" ? "en" : "pt";
    query.set("lang", language);
    history.replaceState(null, "", `?${query}`);
    translate();
  });
}

translate();
try {
  const response = await fetch("ecv.wasm");
  if (!response.ok) throw new Error(`${response.status} ecv.wasm`);
  const imports = { env: { now_us: () => performance.now() * 1000 } };
  const { instance } = await WebAssembly.instantiate(await response.arrayBuffer(), imports);
  robot = instance.exports;
  robot._initialize();
  configure();
  listen();
  requestAnimationFrame(step);
} catch (error) {
  $("message").textContent = TEXT[language].failed + error.message;
}
