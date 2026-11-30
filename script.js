import * as THREE from "three";
import { gsap } from "gsap";
import { SplitText } from "gsap/SplitText";
import { CustomEase } from "gsap/CustomEase";
import { vertexShader, fragmentShader } from "./shaders.js";

gsap.registerPlugin(SplitText, CustomEase);
CustomEase.create("hop", "0.75, 0, 0.075, 1");

const hero = document.querySelector(".hero");
const header = document.querySelector(".header");
const navbar = document.querySelector(".navbar");
const counterText = document.querySelector(".counter p");
const logoLetters = document.querySelectorAll(".logo svg path");
const canvas = document.querySelector(".webgl");

const config = {
  planeCount: 12,
  planeWidth: 350,
  planeHeight: 325,
  planeGap: 10,
  cameraDistance: 600,

  entryStopFromTop: 0.25,
  planesHiddenAtEnd: 1.5,

  highlightExpand: 0.25,
  highlightEdge: 0.1,

  bumpOffsetY: -0.15,
  bumpRadius: 0.5,
  bumpFullSpeed: 2200,
  bumpMaxHeight: 250,
  bumpSmoothing: 0.075,

  // Below this viewport width the image strip scales down proportionally
  // so phones get the same narrow centered column as desktop.
  fullSizeWidth: 650,
  minStripScale: 0.55,

  // After the intro the strip becomes an endless, scroll/swipe-driven loop.
  scrollEase: 0.1,
  wheelMultiplier: 1,
  touchMultiplier: 1.2,
  touchInertia: 260,
};

const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  alpha: true,
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

const scene = new THREE.Scene();

const camera = new THREE.PerspectiveCamera(45, 1, 1, 2000);
camera.position.z = config.cameraDistance;

const strip = new THREE.Group();
scene.add(strip);

const sharedUniforms = {
  uBumpOffsetY: { value: 0 },
  uBumpRadius: { value: 0 },
  uBumpHeight: { value: 0 },
  uMaxWidthScale: { value: 1 + config.highlightExpand },
};

const planeGeometry = new THREE.PlaneGeometry(
  config.planeWidth,
  config.planeHeight,
  32,
  32,
);

const textureLoader = new THREE.TextureLoader();

function getCoverScale(imageAspect) {
  const planeAspect =
    (config.planeWidth * (1 + config.highlightExpand)) / config.planeHeight;

  return planeAspect > imageAspect
    ? new THREE.Vector2(1, imageAspect / planeAspect)
    : new THREE.Vector2(planeAspect / imageAspect, 1);
}

function createPlane(index) {
  const material = new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: {
      ...sharedUniforms,
      uTexture: { value: null },
      uCoverScale: { value: new THREE.Vector2(1, 1) },
      uWidthScale: { value: 1 },
      uSaturation: { value: 0 },
    },
  });

  textureLoader.load(`./img${index + 1}.jpg`, (texture) => {
    texture.colorSpace = THREE.SRGBColorSpace;
    material.uniforms.uTexture.value = texture;
    material.uniforms.uCoverScale.value = getCoverScale(
      texture.image.width / texture.image.height,
    );
  });

  const plane = new THREE.Mesh(planeGeometry, material);
  plane.position.y = -index * (config.planeHeight + config.planeGap);

  return plane;
}

for (let i = 0; i < config.planeCount; i++) {
  strip.add(createPlane(i));
}

const stripProgress = { entry: 0, travel: 0 };

const layout = {
  scale: 1,
  planeStep: 0,
  loopLength: 0,
  startY: 0,
  entryDistance: 0,
  travelDistance: 0,
  highlightStartY: 0,
  highlightPeakY: 0,
  highlightEndY: 0,
};

function updateLayout() {
  const width = hero.clientWidth;
  const height = hero.clientHeight;

  renderer.setSize(width, height);

  camera.aspect = width / height;
  camera.fov =
    2 * Math.atan(height / 2 / config.cameraDistance) * (180 / Math.PI);
  camera.updateProjectionMatrix();

  const scale = Math.min(
    1,
    Math.max(config.minStripScale, width / config.fullSizeWidth),
  );
  layout.scale = scale;
  strip.scale.set(scale, scale, 1);

  const halfPlane = (config.planeHeight / 2) * scale;
  const planeStep = (config.planeHeight + config.planeGap) * scale;
  layout.planeStep = planeStep;
  layout.loopLength = config.planeCount * planeStep;
  const stripBottomY = -(config.planeCount - 1) * planeStep - halfPlane;
  const endY =
    -height / 2 - stripBottomY - config.planesHiddenAtEnd * planeStep;

  layout.startY = -height / 2 - halfPlane;
  layout.entryDistance = height * (1 - config.entryStopFromTop);
  layout.travelDistance = endY - layout.startY - layout.entryDistance;

  const highlightEdge = height * config.highlightEdge;

  layout.highlightStartY = -height / 2 - halfPlane;
  layout.highlightPeakY = -height / 2 + highlightEdge + halfPlane;
  layout.highlightEndY = height / 2 - highlightEdge - halfPlane;

  sharedUniforms.uBumpOffsetY.value = height * config.bumpOffsetY;
  sharedUniforms.uBumpRadius.value = height * config.bumpRadius;
}

updateLayout();
window.addEventListener("resize", updateLayout);

let previousStripOffset = 0;
let bumpHeight = 0;

function updateBump(stripOffset, deltaTime) {
  const seconds = deltaTime / 1000;
  const stripSpeed =
    seconds > 0 ? Math.abs(stripOffset - previousStripOffset) / seconds : 0;
  previousStripOffset = stripOffset;

  const targetHeight =
    config.bumpMaxHeight *
    layout.scale *
    Math.min(stripSpeed / (config.bumpFullSpeed * layout.scale), 1);

  bumpHeight += (targetHeight - bumpHeight) * config.bumpSmoothing;
  sharedUniforms.uBumpHeight.value = bumpHeight;
}

function updateHighlights() {
  strip.children.forEach((plane) => {
    const planeY = strip.position.y + plane.position.y * layout.scale;

    const grow = THREE.MathUtils.smoothstep(
      planeY,
      layout.highlightStartY,
      layout.highlightPeakY,
    );
    const shrink = THREE.MathUtils.smoothstep(
      planeY,
      layout.highlightPeakY,
      layout.highlightEndY,
    );
    const highlight = grow * (1 - shrink);

    plane.scale.x = 1 + config.highlightExpand * highlight;
    plane.material.uniforms.uWidthScale.value = plane.scale.x;
    plane.material.uniforms.uSaturation.value = highlight;
  });
}

// Scroll state, measured in plane steps so it survives resizes/rotation.
const scroll = { enabled: false, target: 0, current: 0, base: [] };

function enableScroll() {
  scroll.base = strip.children.map(
    (plane) =>
      (strip.position.y + plane.position.y * layout.scale) / layout.planeStep,
  );
  scroll.target = scroll.current = 0;
  previousStripOffset = 0;
  strip.position.y = 0;
  scroll.enabled = true;
}

function addScroll(pixels) {
  if (!scroll.enabled || !layout.planeStep) return;
  scroll.target += pixels / layout.planeStep;
}

function updateLoop(deltaTime) {
  const ease = 1 - Math.pow(1 - config.scrollEase, deltaTime / (1000 / 60));
  scroll.current += (scroll.target - scroll.current) * ease;

  const step = layout.planeStep;
  const length = layout.loopLength;

  strip.children.forEach((plane, index) => {
    let y = (scroll.base[index] + scroll.current) * step;
    y = ((((y + length / 2) % length) + length) % length) - length / 2;
    plane.position.y = y / layout.scale;
  });

  return scroll.current * step;
}

gsap.ticker.add((time, deltaTime) => {
  let stripOffset;

  if (scroll.enabled) {
    stripOffset = updateLoop(deltaTime);
  } else {
    stripOffset =
      stripProgress.entry * layout.entryDistance +
      stripProgress.travel * layout.travelDistance;
    strip.position.y = layout.startY + stripOffset;
  }

  updateBump(stripOffset, deltaTime);
  updateHighlights();

  renderer.render(scene, camera);
});

// Input: wheel, touch swipe (with inertia) and keyboard. The page itself never
// scrolls, so block the browser's own gestures (pull-to-refresh, rubber band).
window.addEventListener(
  "wheel",
  (event) => {
    event.preventDefault();
    const unit =
      event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? innerHeight : 1;
    addScroll(event.deltaY * unit * config.wheelMultiplier);
  },
  { passive: false },
);

// Pointer Events cover touch, pen and mouse-drag in every browser mode
// (including "Request Desktop Website" on phones).
const drag = { active: false, id: null, y: 0, time: 0, velocity: 0 };

window.addEventListener("pointerdown", (event) => {
  if (event.pointerType === "mouse" && event.button !== 0) return;
  drag.active = true;
  drag.id = event.pointerId;
  drag.y = event.clientY;
  drag.time = performance.now();
  drag.velocity = 0;
});

window.addEventListener("pointermove", (event) => {
  if (!drag.active || event.pointerId !== drag.id) return;
  const now = performance.now();
  const multiplier =
    event.pointerType === "mouse" ? 1 : config.touchMultiplier;
  const delta = (drag.y - event.clientY) * multiplier;
  const elapsed = Math.max(now - drag.time, 1);

  drag.velocity = drag.velocity * 0.2 + (delta / elapsed) * 0.8;
  drag.y = event.clientY;
  drag.time = now;

  addScroll(delta);
});

function endDrag(event) {
  if (!drag.active || event.pointerId !== drag.id) return;
  if (performance.now() - drag.time < 100) {
    addScroll(drag.velocity * config.touchInertia);
  }
  drag.active = false;
  drag.velocity = 0;
}

window.addEventListener("pointerup", endDrag);
window.addEventListener("pointercancel", endDrag);

// Stop the browser's own touch gestures (pull-to-refresh, rubber-band, zoom).
const blockGesture = (event) => event.preventDefault();
window.addEventListener("touchmove", blockGesture, { passive: false });
window.addEventListener("gesturestart", blockGesture, { passive: false });

window.addEventListener("keydown", (event) => {
  const keys = { ArrowDown: 1, PageDown: 2, " ": 2, ArrowUp: -1, PageUp: -2 };
  if (!(event.key in keys)) return;
  event.preventDefault();
  addScroll(keys[event.key] * layout.planeStep);
});

const loader = { progress: 0 };

function renderLoaderProgress() {
  counterText.textContent = `${Math.round(loader.progress)}%`;
  navbar.style.setProperty("--progress", `${loader.progress}%`);
}

function getLoaderSteps() {
  const stepCount = gsap.utils.random(4, 5, 1);
  const steps = Array.from({ length: stepCount - 1 }, () =>
    gsap.utils.random(5, 95, 1),
  ).sort((a, b) => a - b);

  return [...steps, 100];
}

gsap.set(header, { y: hero.clientHeight - header.offsetHeight });
gsap.set(logoLetters, { y: "125%" });
renderLoaderProgress();

await document.fonts.ready;

const navSplit = SplitText.create(".nav-items p", {
  type: "words",
  mask: "words",
  wordsClass: "word",
});

const copySplits = gsap.utils
  .toArray(".mail p, .info p, .copyright p")
  .map((paragraph) =>
    SplitText.create(paragraph, {
      type: "lines",
      mask: "lines",
      linesClass: "line",
    }),
  );

gsap.set(navSplit.words, { y: "100%" });
copySplits.forEach((split) => gsap.set(split.lines, { y: "100%" }));

const tl = gsap.timeline({ delay: 0.5 });

getLoaderSteps().forEach((step) => {
  tl.to(
    loader,
    {
      progress: step,
      duration: 1,
      ease: "hop",
      onUpdate: renderLoaderProgress,
    },
    "+=0.25",
  );
});

tl.call(() => {
  const counterSplit = SplitText.create(counterText, {
    type: "words",
    mask: "words",
    wordsClass: "word",
  });

  gsap.to(counterSplit.words, {
    y: "-100%",
    duration: 0.75,
    ease: "power3.out",
    delay: 0.25,
  });
});

tl.to(
  navSplit.words,
  {
    y: "0%",
    duration: 0.75,
    ease: "power3.out",
    stagger: 0.1,
  },
  "<0.5",
);

tl.to(
  logoLetters,
  {
    y: "0%",
    duration: 1,
    ease: "power3.out",
    stagger: 0.1,
  },
  "<",
);

tl.to(stripProgress, {
  entry: 1,
  duration: 2,
  ease: "hop",
});

tl.to(
  stripProgress,
  {
    travel: 1,
    duration: 3.5,
    ease: "hop",
    onComplete: enableScroll,
  },
  "<0.75",
);

tl.to(
  header,
  {
    y: 0,
    duration: 3.5,
    ease: "hop",
  },
  "<",
);

tl.addLabel("siteCopy", "<1.5");

copySplits.forEach((split) => {
  tl.to(
    split.lines,
    {
      y: "0%",
      duration: 1,
      ease: "power3.out",
      stagger: 0.1,
    },
    "siteCopy",
  );
});
