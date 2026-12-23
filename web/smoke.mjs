// Prova que o módulo WebAssembly carrega e segue um alvo, sem navegador.
//   node web/smoke.mjs web/dist/ecv.wasm
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const [W, H] = [320, 240];
const { instance } = await WebAssembly.instantiate(readFileSync(process.argv[2]), {
  env: { now_us: () => performance.now() * 1000 },
});
const robot = instance.exports;
robot._initialize();
robot.ecv_configure(1, 60);

function film(cx, cy, visible = true) {
  const frame = new Uint8Array(robot.memory.buffer, robot.ecv_frame(), W * H * 4).fill(40);
  for (let y = cy - 20; visible && y < cy + 20; y++) {
    for (let x = cx - 20; x < cx + 20; x++) frame.set([210, 30, 30, 255], (y * W + x) * 4);
  }
  robot.ecv_process(1 / 30);
  return { state: robot.ecv_value(0), x: robot.ecv_value(1), y: robot.ecv_value(2), roi: robot.ecv_value(9) };
}

for (let x = 60; x <= 200; x += 4) film(x, 120);
const tracked = film(204, 120);
assert.equal(tracked.state, 1);
assert.ok(Math.abs(tracked.x - 204) < 10 && Math.abs(tracked.y - 120) <= 1, JSON.stringify(tracked));
assert.ok(tracked.roi < 160, "a ROI devia ter estreitado");
const hidden = film(0, 0, false);
assert.equal(hidden.state, 2);
for (let i = 0; i < 20; i++) film(0, 0, false);
assert.equal(film(0, 0, false).state, 0);
console.log("módulo WebAssembly: segue, prevê e volta a procurar");
