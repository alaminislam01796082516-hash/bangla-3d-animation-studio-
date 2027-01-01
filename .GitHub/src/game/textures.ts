import * as THREE from 'three';

export interface ProceduralTextureSet {
  busSideMap: THREE.CanvasTexture;
  busSideBump: THREE.CanvasTexture;
  busSideRough: THREE.CanvasTexture;
  busFrontMap: THREE.CanvasTexture;
  busRearMap: THREE.CanvasTexture;
  rustMetalMap: THREE.CanvasTexture;
  rustMetalBump: THREE.CanvasTexture;
  rustMetalRough: THREE.CanvasTexture;
  windshieldCrackMap: THREE.CanvasTexture;
  windshieldCrackBump: THREE.CanvasTexture;
  tireTreadMap: THREE.CanvasTexture;
  tireTreadBump: THREE.CanvasTexture;
  seatWovenMap: THREE.CanvasTexture;
  seatWovenBump: THREE.CanvasTexture;
  kachaRoadMap: THREE.CanvasTexture;
  kachaRoadBump: THREE.CanvasTexture;
  kachaRoadRough: THREE.CanvasTexture;
  redHillMap: THREE.CanvasTexture;
  redHillBump: THREE.CanvasTexture;
  grassPlainMap: THREE.CanvasTexture;
  grassPlainBump: THREE.CanvasTexture;
  corrugatedTinMap: THREE.CanvasTexture;
  corrugatedTinBump: THREE.CanvasTexture;
  thatchRoofMap: THREE.CanvasTexture;
  barkMap: THREE.CanvasTexture;
  barkBump: THREE.CanvasTexture;
  contactShadowMap: THREE.CanvasTexture;
  dustPuffMap: THREE.CanvasTexture;
  dieselSmokeMap: THREE.CanvasTexture;
  dieselSmokeRimMap: THREE.CanvasTexture;
  glowSpriteMap: THREE.CanvasTexture;
  beamConeMap: THREE.CanvasTexture;
  destinationBoardMap: THREE.CanvasTexture;
  licensePlateMap: THREE.CanvasTexture;
  dashboardGaugeMap: THREE.CanvasTexture;
  lungiMaps: THREE.CanvasTexture[];
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function seededRand(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function configureTex(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  maxAnisotropy: number,
  repeatX = 1,
  repeatY = 1,
  wrap = true
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = Math.min(8, maxAnisotropy);
  if (wrap) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
  } else {
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
  }
  tex.repeat.set(repeatX, repeatY);
  tex.needsUpdate = true;
  return tex;
}

function paintRustAndDust(
  ctx: CanvasRenderingContext2D,
  bumpCtx: CanvasRenderingContext2D | null,
  roughCtx: CanvasRenderingContext2D | null,
  w: number,
  h: number,
  seed: number,
  rustAmount = 1.0,
  dustHeight = 0.34
) {
  const rnd = seededRand(seed);

  // Fine peeling paint speckles & oxidation blotches
  const patchCount = Math.floor(85 * rustAmount);
  for (let i = 0; i < patchCount; i++) {
    const x = rnd() * w;
    const y = rnd() * h;
    const rx = 8 + rnd() * 44;
    const ry = 6 + rnd() * 26;
    const nearSeam = Math.random() < 0.45;
    const py = nearSeam ? (rnd() < 0.5 ? h * (0.04 + rnd() * 0.14) : h * (0.72 + rnd() * 0.26)) : y;

    // Peeling pale primer ring
    ctx.save();
    ctx.fillStyle = `rgba(182, 166, 134, ${0.14 + rnd() * 0.2})`;
    ctx.beginPath();
    ctx.ellipse(x, py, rx * 1.12, ry * 1.12, rnd() * Math.PI, 0, Math.PI * 2);
    ctx.fill();

    // Inner deep rust patch
    const rustShade = rnd();
    const r = Math.floor(105 + rustShade * 55);
    const g = Math.floor(52 + rustShade * 32);
    const b = Math.floor(26 + rustShade * 20);
    ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${0.38 + rnd() * 0.46})`;
    ctx.beginPath();
    ctx.ellipse(x, py, rx * 0.82, ry * 0.72, rnd() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    if (bumpCtx) {
      bumpCtx.fillStyle = `rgba(60,60,60,${0.4 + rnd() * 0.4})`;
      bumpCtx.beginPath();
      bumpCtx.ellipse(x, py, rx * 0.9, ry * 0.8, 0, 0, Math.PI * 2);
      bumpCtx.fill();
    }
    if (roughCtx) {
      roughCtx.fillStyle = `rgba(240,240,240,${0.55 + rnd() * 0.35})`;
      roughCtx.beginPath();
      roughCtx.ellipse(x, py, rx, ry, 0, 0, Math.PI * 2);
      roughCtx.fill();
    }
  }

  // Vertical rain-rust drip streaks under seams
  for (let i = 0; i < Math.floor(48 * rustAmount); i++) {
    const x = rnd() * w;
    const yStart = rnd() * h * 0.6;
    const len = 25 + rnd() * 140;
    const grad = ctx.createLinearGradient(x, yStart, x, yStart + len);
    grad.addColorStop(0, `rgba(98, 46, 22, ${0.42 + rnd() * 0.3})`);
    grad.addColorStop(1, 'rgba(98, 46, 22, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(x, yStart, 2 + rnd() * 5, len);
  }

  // Heavy lower-panel kacha mud & dust splatter
  const mudY = h * (1 - dustHeight);
  const dustGrad = ctx.createLinearGradient(0, mudY, 0, h);
  dustGrad.addColorStop(0, 'rgba(138, 104, 72, 0)');
  dustGrad.addColorStop(0.45, 'rgba(128, 92, 62, 0.38)');
  dustGrad.addColorStop(0.82, 'rgba(104, 74, 49, 0.72)');
  dustGrad.addColorStop(1, 'rgba(84, 58, 37, 0.86)');
  ctx.fillStyle = dustGrad;
  ctx.fillRect(0, mudY, w, h - mudY);

  for (let i = 0; i < 240; i++) {
    const x = rnd() * w;
    const y = mudY + rnd() * (h - mudY);
    const sz = 1.5 + rnd() * 6;
    ctx.fillStyle = `rgba(${90 + Math.floor(rnd() * 45)}, ${65 + Math.floor(rnd() * 30)}, ${42 + Math.floor(rnd() * 20)}, ${0.22 + rnd() * 0.35})`;
    ctx.beginPath();
    ctx.arc(x, y, sz, 0, Math.PI * 2);
    ctx.fill();
  }

  if (roughCtx) {
    const rg = roughCtx.createLinearGradient(0, mudY, 0, h);
    rg.addColorStop(0, 'rgba(235,235,235,0)');
    rg.addColorStop(1, 'rgba(250,250,250,0.9)');
    roughCtx.fillStyle = rg;
    roughCtx.fillRect(0, mudY, w, h - mudY);
  }
}

export function createSignTexture(
  titleBn: string,
  subtitleBn: string,
  bgColor: string,
  textColor: string,
  accentColor: string,
  maxAnisotropy: number,
  weathered = true
): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 160);
  ctx.fillStyle = bgColor;
  ctx.fillRect(0, 0, 512, 160);

  // Double border frame
  ctx.strokeStyle = accentColor;
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, 496, 144);
  ctx.strokeStyle = textColor;
  ctx.globalAlpha = 0.5;
  ctx.lineWidth = 2;
  ctx.strokeRect(20, 20, 472, 120);
  ctx.globalAlpha = 1;

  // Title text
  ctx.fillStyle = textColor;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 54px "Hind Siliguri", "Tiro Bangla", sans-serif';
  ctx.fillText(titleBn, 256, subtitleBn ? 66 : 82, 456);

  if (subtitleBn) {
    ctx.font = '600 28px "Hind Siliguri", sans-serif';
    ctx.fillStyle = accentColor;
    ctx.fillText(subtitleBn, 256, 118, 440);
  }

  if (weathered) {
    const rnd = seededRand(titleBn.length * 131 + bgColor.charCodeAt(1));
    for (let i = 0; i < 18; i++) {
      ctx.fillStyle = `rgba(110, 58, 30, ${0.12 + rnd() * 0.25})`;
      ctx.beginPath();
      ctx.ellipse(rnd() * 512, rnd() * 160, 8 + rnd() * 24, 5 + rnd() * 16, rnd(), 0, Math.PI * 2);
      ctx.fill();
    }
    // Slight sun-fade film
    ctx.fillStyle = 'rgba(235, 222, 196, 0.14)';
    ctx.fillRect(0, 0, 512, 160);
  }

  return configureTex(c, true, maxAnisotropy, 1, 1, false);
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextureSet {
  const allTex: THREE.CanvasTexture[] = [];
  const track = (t: THREE.CanvasTexture) => {
    allTex.push(t);
    return t;
  };

  // 1. BUS SIDE PANEL ("ইতিহাস পরিবহন") - Albedo, Bump, Roughness
  const [bsC, bs] = makeCanvas(1024, 512);
  const [bsBC, bsB] = makeCanvas(1024, 512);
  const [bsRC, bsR] = makeCanvas(1024, 512);

  // Faded vintage Bangladeshi rural green upper & cream mid band & weathered maroon-red skirt
  bs.fillStyle = '#2f5d47'; // faded vintage forest green
  bs.fillRect(0, 0, 1024, 512);
  bs.fillStyle = '#cbb98e'; // aged cream stripe band
  bs.fillRect(0, 168, 1024, 152);
  bs.fillStyle = '#8b3a2c'; // faded rust-red accent stripe
  bs.fillRect(0, 156, 1024, 20);
  bs.fillRect(0, 314, 1024, 22);
  bs.fillStyle = '#b98234'; // faded ochre thin pin stripe
  bs.fillRect(0, 344, 1024, 12);
  bs.fillStyle = '#254a39'; // darker green lower panel
  bs.fillRect(0, 356, 1024, 156);

  // Subtle sun-faded vertical brush variations & panel seams
  bsB.fillStyle = '#808080';
  bsB.fillRect(0, 0, 1024, 512);
  bsR.fillStyle = '#9e9e9e'; // ~0.62 base weathered paint roughness
  bsR.fillRect(0, 0, 1024, 512);

  for (let x = 128; x < 1024; x += 128) {
    bs.fillStyle = 'rgba(20, 24, 18, 0.35)';
    bs.fillRect(x, 0, 2, 512);
    bsB.fillStyle = '#383838';
    bsB.fillRect(x, 0, 3, 512);
    // Rivet rows along seams
    for (let y = 24; y < 500; y += 28) {
      bs.fillStyle = 'rgba(72, 42, 24, 0.55)';
      bs.beginPath();
      bs.arc(x + 8, y, 2.2, 0, Math.PI * 2);
      bs.fill();
      bsB.fillStyle = '#d0d0d0';
      bsB.beginPath();
      bsB.arc(x + 8, y, 2.5, 0, Math.PI * 2);
      bsB.fill();
    }
  }

  // Painted classic floral/stripe ornament at front and rear ends
  bs.strokeStyle = 'rgba(218, 170, 74, 0.65)';
  bs.lineWidth = 6;
  bs.beginPath();
  bs.moveTo(40, 290);
  bs.quadraticCurveTo(130, 195, 220, 240);
  bs.moveTo(804, 240);
  bs.quadraticCurveTo(894, 195, 984, 290);
  bs.stroke();

  // Weathered faded Bengali lettering: "ইতিহাস পরিবহন"
  bs.save();
  bs.textAlign = 'center';
  bs.textBaseline = 'middle';
  bs.font = 'bold 92px "Tiro Bangla", "Hind Siliguri", serif';
  // Shadow/outline for hand-painted rural bus sign look
  bs.fillStyle = 'rgba(42, 24, 14, 0.72)';
  bs.fillText('ইতিহাস পরিবহন', 515, 242);
  bs.fillStyle = '#8e281f'; // weathered crimson
  bs.fillText('ইতিহাস পরিবহন', 511, 237);
  bs.lineWidth = 2.5;
  bs.strokeStyle = 'rgba(232, 194, 102, 0.62)';
  bs.strokeText('ইতিহাস পরিবহন', 511, 237);

  bs.font = '600 28px "Hind Siliguri", sans-serif';
  bs.fillStyle = 'rgba(34, 48, 36, 0.78)';
  bs.fillText('ঢাকা • সাভার • আশুলিয়া • সিরাজগঞ্জ • রংপুর • দিনাজপুর', 512, 294);
  bs.restore();

  // Fading scuff pass across lettering so paint looks aged/peeling
  const rndSide = seededRand(404);
  for (let i = 0; i < 65; i++) {
    bs.fillStyle = `rgba(203, 185, 142, ${0.12 + rndSide() * 0.25})`;
    bs.fillRect(220 + rndSide() * 580, 185 + rndSide() * 110, 6 + rndSide() * 24, 2 + rndSide() * 6);
  }

  paintRustAndDust(bs, bsB, bsR, 1024, 512, 107, 1.15, 0.36);

  const busSideMap = track(configureTex(bsC, true, maxAnisotropy, 1, 1, false));
  const busSideBump = track(configureTex(bsBC, false, maxAnisotropy, 1, 1, false));
  const busSideRough = track(configureTex(bsRC, false, maxAnisotropy, 1, 1, false));

  // 2. BUS FRONT PANEL
  const [bfC, bf] = makeCanvas(512, 512);
  bf.fillStyle = '#2d5843';
  bf.fillRect(0, 0, 512, 512);
  bf.fillStyle = '#cab78b';
  bf.fillRect(0, 220, 512, 92);
  bf.fillStyle = '#8b3a2c';
  bf.fillRect(0, 206, 512, 18);
  bf.fillRect(0, 310, 512, 18);
  bf.textAlign = 'center';
  bf.textBaseline = 'middle';
  bf.font = 'bold 54px "Tiro Bangla", "Hind Siliguri", serif';
  bf.fillStyle = '#7e221a';
  bf.fillText('ইতিহাস পরিবহন', 256, 265);
  bf.font = '600 26px "Hind Siliguri", sans-serif';
  bf.fillStyle = '#e5cf94';
  bf.fillText('গ্রাম বাংলা লোকাল সার্ভিস', 256, 176);
  paintRustAndDust(bf, null, null, 512, 512, 209, 1.2, 0.34);
  const busFrontMap = track(configureTex(bfC, true, maxAnisotropy, 1, 1, false));

  // 3. BUS REAR PANEL
  const [brC, br] = makeCanvas(512, 512);
  br.fillStyle = '#294f3c';
  br.fillRect(0, 0, 512, 512);
  br.fillStyle = '#c8b58a';
  br.fillRect(0, 210, 512, 110);
  br.fillStyle = '#923a2c';
  br.fillRect(0, 198, 512, 18);
  br.fillRect(0, 318, 512, 18);
  br.textAlign = 'center';
  br.textBaseline = 'middle';
  br.font = 'bold 52px "Tiro Bangla", "Hind Siliguri", serif';
  br.fillStyle = '#86261d';
  br.fillText('ইতিহাস পরিবহন', 256, 255);
  br.font = '600 26px "Hind Siliguri", sans-serif';
  br.fillStyle = '#2b382c';
  br.fillText('দূরত্ব বজায় রাখুন', 256, 298);
  // Decorative red-gold bumper warning
  br.fillStyle = '#d39e38';
  br.font = 'bold 24px "Hind Siliguri", sans-serif';
  br.fillText('আল্লাহ ভরসা', 256, 148);
  paintRustAndDust(br, null, null, 512, 512, 313, 1.35, 0.42);
  const busRearMap = track(configureTex(brC, true, maxAnisotropy, 1, 1, false));

  // 4. RUSTED METAL (roof, bumper, undercarriage, rails)
  const [rmC, rm] = makeCanvas(512, 512);
  const [rmBC, rmB] = makeCanvas(512, 512);
  const [rmRC, rmR] = makeCanvas(512, 512);
  rm.fillStyle = '#5c4b3d';
  rm.fillRect(0, 0, 512, 512);
  rmB.fillStyle = '#808080';
  rmB.fillRect(0, 0, 512, 512);
  rmR.fillStyle = '#d4d4d4';
  rmR.fillRect(0, 0, 512, 512);
  paintRustAndDust(rm, rmB, rmR, 512, 512, 517, 2.2, 0.5);
  const rustMetalMap = track(configureTex(rmC, true, maxAnisotropy, 2, 2));
  const rustMetalBump = track(configureTex(rmBC, false, maxAnisotropy, 2, 2));
  const rustMetalRough = track(configureTex(rmRC, false, maxAnisotropy, 2, 2));

  // 5. CRACKED FRONT WINDSHIELD (albedo+alpha & bump)
  const [wsC, ws] = makeCanvas(1024, 512);
  const [wsBC, wsB] = makeCanvas(1024, 512);
  ws.clearRect(0, 0, 1024, 512);
  wsB.fillStyle = '#808080';
  wsB.fillRect(0, 0, 1024, 512);

  // Subtle dusty green glass tint along outer border
  const gBorder = ws.createRadialGradient(512, 256, 220, 512, 256, 560);
  gBorder.addColorStop(0, 'rgba(182, 206, 198, 0.14)');
  gBorder.addColorStop(0.75, 'rgba(168, 178, 154, 0.24)');
  gBorder.addColorStop(1, 'rgba(124, 108, 82, 0.56)');
  ws.fillStyle = gBorder;
  ws.fillRect(0, 0, 1024, 512);

  // Wiper arc dust contrast
  ws.save();
  ws.strokeStyle = 'rgba(136, 118, 92, 0.18)';
  ws.lineWidth = 18;
  ws.beginPath();
  ws.arc(270, 520, 385, Math.PI * 1.12, Math.PI * 1.72);
  ws.stroke();
  ws.beginPath();
  ws.arc(740, 520, 385, Math.PI * 1.24, Math.PI * 1.86);
  ws.stroke();
  ws.restore();

  // Spiderweb crack on left corner (passenger side, clear enough for authentic view)
  const drawCrack = (
    cx: number,
    cy: number,
    rays: number,
    maxR: number,
    seedVal: number,
    alpha: number
  ) => {
    const rnd = seededRand(seedVal);
    for (let i = 0; i < rays; i++) {
      const baseAngle = (i / rays) * Math.PI * 2 + (rnd() - 0.5) * 0.25;
      const len = maxR * (0.45 + rnd() * 0.55);
      let x = cx;
      let y = cy;
      ws.beginPath();
      wsB.beginPath();
      ws.moveTo(x, y);
      wsB.moveTo(x, y);
      const segs = 5;
      for (let s = 1; s <= segs; s++) {
        const d = (len / segs) * s;
        const jitter = (rnd() - 0.5) * 0.22;
        x = cx + Math.cos(baseAngle + jitter) * d;
        y = cy + Math.sin(baseAngle + jitter) * d;
        ws.lineTo(x, y);
        wsB.lineTo(x, y);
      }
      ws.strokeStyle = `rgba(242, 248, 246, ${alpha})`;
      ws.lineWidth = 1.6;
      ws.stroke();
      wsB.strokeStyle = '#ffffff';
      wsB.lineWidth = 2.6;
      wsB.stroke();
    }
    // Concentric rings around impact
    for (let r = 16; r < maxR * 0.42; r += 18 + rnd() * 14) {
      ws.strokeStyle = `rgba(235, 242, 240, ${alpha * 0.7})`;
      ws.lineWidth = 1.1;
      ws.beginPath();
      ws.arc(cx, cy, r, rnd() * 0.5, Math.PI * 1.45 + rnd() * 0.7);
      ws.stroke();
      wsB.strokeStyle = '#d8d8d8';
      wsB.lineWidth = 1.8;
      wsB.beginPath();
      wsB.arc(cx, cy, r, 0, Math.PI * 1.6);
      wsB.stroke();
    }
  };
  drawCrack(215, 195, 11, 145, 777, 0.72);
  drawCrack(830, 355, 7, 92, 888, 0.58);

  // Subtle micro scratches across glass
  const rndSc = seededRand(909);
  for (let i = 0; i < 40; i++) {
    const sx = rndSc() * 1024;
    const sy = rndSc() * 512;
    const ang = rndSc() * Math.PI;
    const l = 20 + rndSc() * 75;
    ws.strokeStyle = `rgba(255,255,255,${0.08 + rndSc() * 0.14})`;
    ws.lineWidth = 0.8;
    ws.beginPath();
    ws.moveTo(sx, sy);
    ws.lineTo(sx + Math.cos(ang) * l, sy + Math.sin(ang) * l);
    ws.stroke();
  }

  const windshieldCrackMap = track(configureTex(wsC, true, maxAnisotropy, 1, 1, false));
  const windshieldCrackBump = track(configureTex(wsBC, false, maxAnisotropy, 1, 1, false));

  // 6. GROOVED VINTAGE TIRE TREAD
  const [trC, tr] = makeCanvas(512, 256);
  const [trBC, trB] = makeCanvas(512, 256);
  tr.fillStyle = '#252422';
  tr.fillRect(0, 0, 512, 256);
  trB.fillStyle = '#303030';
  trB.fillRect(0, 0, 512, 256);
  // Deep dusty grooves & rubber lugs
  for (let y = 0; y < 256; y += 32) {
    // Center ribbed rubber
    tr.fillStyle = '#3a3530';
    trB.fillStyle = '#e0e0e0';
    tr.fillRect(18, y + 6, 130, 20);
    tr.fillRect(190, y + 6, 130, 20);
    tr.fillRect(362, y + 6, 130, 20);
    trB.fillRect(18, y + 6, 130, 20);
    trB.fillRect(190, y + 6, 130, 20);
    trB.fillRect(362, y + 6, 130, 20);

    // Kacha mud packed into grooves
    tr.fillStyle = '#73573d';
    tr.fillRect(0, y, 512, 5);
    tr.fillRect(156, y, 26, 32);
    tr.fillRect(328, y, 26, 32);
  }
  const tireTreadMap = track(configureTex(trC, true, maxAnisotropy, 4, 1));
  const tireTreadBump = track(configureTex(trBC, false, maxAnisotropy, 4, 1));

  // 7. WOVEN / STITCHED VINTAGE BUS SEAT REXINE
  const [stC, st] = makeCanvas(256, 256);
  const [stBC, stB] = makeCanvas(256, 256);
  st.fillStyle = '#5c332d'; // worn maroon vinyl
  st.fillRect(0, 0, 256, 256);
  stB.fillStyle = '#808080';
  stB.fillRect(0, 0, 256, 256);
  // Woven diamond texture + stitched vertical ribs
  for (let y = 0; y < 256; y += 8) {
    for (let x = 0; x < 256; x += 8) {
      const alt = ((x + y) / 8) % 2 === 0;
      st.fillStyle = alt ? 'rgba(255,220,180,0.05)' : 'rgba(0,0,0,0.09)';
      st.fillRect(x, y, 8, 8);
      stB.fillStyle = alt ? '#9c9c9c' : '#6c6c6c';
      stB.fillRect(x, y, 8, 8);
    }
  }
  for (let x = 32; x < 256; x += 32) {
    st.fillStyle = 'rgba(26, 12, 10, 0.55)';
    st.fillRect(x, 0, 3, 256);
    stB.fillStyle = '#252525';
    stB.fillRect(x, 0, 3, 256);
  }
  const rndSt = seededRand(612);
  for (let i = 0; i < 16; i++) {
    st.fillStyle = `rgba(176, 146, 114, ${0.1 + rndSt() * 0.16})`;
    st.beginPath();
    st.ellipse(rndSt() * 256, rndSt() * 256, 12 + rndSt() * 24, 8 + rndSt() * 14, 0, 0, Math.PI * 2);
    st.fill();
  }
  const seatWovenMap = track(configureTex(stC, true, maxAnisotropy, 1, 1));
  const seatWovenBump = track(configureTex(stBC, false, maxAnisotropy, 1, 1));

  // 8. REALISTIC KACHA DIRT ROAD (1024px multi-layer albedo, bump, roughness)
  const [krC, kr] = makeCanvas(1024, 1024);
  const [krBC, krB] = makeCanvas(1024, 1024);
  const [krRC, krR] = makeCanvas(1024, 1024);
  const rndKr = seededRand(821);

  // Layer A: Dried clay / soil base with mottled warm variation
  kr.fillStyle = '#9d7952';
  kr.fillRect(0, 0, 1024, 1024);
  krB.fillStyle = '#808080';
  krB.fillRect(0, 0, 1024, 1024);
  krR.fillStyle = '#dcdcdc';
  krR.fillRect(0, 0, 1024, 1024);

  for (let i = 0; i < 160; i++) {
    const x = rndKr() * 1024;
    const y = rndKr() * 1024;
    const rx = 28 + rndKr() * 95;
    const ry = 36 + rndKr() * 130;
    const lighter = rndKr() > 0.45;
    const g = kr.createRadialGradient(x, y, 4, x, y, Math.max(rx, ry));
    if (lighter) {
      g.addColorStop(0, `rgba(182, 146, 102, ${0.18 + rndKr() * 0.14})`);
      g.addColorStop(1, 'rgba(182, 146, 102, 0)');
    } else {
      g.addColorStop(0, `rgba(116, 84, 52, ${0.18 + rndKr() * 0.16})`);
      g.addColorStop(1, 'rgba(116, 84, 52, 0)');
    }
    kr.fillStyle = g;
    kr.beginPath();
    kr.ellipse(x, y, rx, ry, (rndKr() - 0.5) * 0.4, 0, Math.PI * 2);
    kr.fill();

    // Subtle bump undulation for uneven clay surface
    const bg = krB.createRadialGradient(x, y, 6, x, y, Math.max(rx, ry));
    const bv = lighter ? 155 : 102;
    bg.addColorStop(0, `rgba(${bv},${bv},${bv},0.22)`);
    bg.addColorStop(1, 'rgba(128,128,128,0)');
    krB.fillStyle = bg;
    krB.fillRect(x - rx, y - ry, rx * 2, ry * 2);
  }

  // Layer B: Soft organic feathered road shoulders (dusty clay -> grass tufts, never hard straight line!)
  for (const isLeft of [true, false]) {
    const baseStart = isLeft ? 0 : 1024;
    const dir = isLeft ? 1 : -1;
    for (let y = 0; y < 1024; y += 8) {
      const wave =
        Math.sin((y / 1024) * Math.PI * 6) * 24 +
        Math.sin((y / 1024) * Math.PI * 14 + (isLeft ? 0 : 2.1)) * 12;
      const shoulderW = 195 + wave;
      const x1 = baseStart;
      const x2 = baseStart + dir * shoulderW;
      const sg = kr.createLinearGradient(x1, y, x2, y);
      sg.addColorStop(0, 'rgba(92, 108, 56, 0.96)');
      sg.addColorStop(0.28, 'rgba(112, 104, 62, 0.72)');
      sg.addColorStop(0.62, 'rgba(148, 122, 82, 0.36)');
      sg.addColorStop(1, 'rgba(157, 121, 82, 0)');
      kr.fillStyle = sg;
      kr.fillRect(Math.min(x1, x2), y, Math.abs(x2 - x1), 10);

      // Shoulder grass/dust bump roughness
      const rg = krR.createLinearGradient(x1, y, x2, y);
      rg.addColorStop(0, 'rgba(248,248,248,0.85)');
      rg.addColorStop(1, 'rgba(220,220,220,0)');
      krR.fillStyle = rg;
      krR.fillRect(Math.min(x1, x2), y, Math.abs(x2 - x1), 10);
    }
  }

  // Layer C: Dual compacted wheel ruts with raised dusty berms & worn tire sheen
  for (const tx of [282, 396, 628, 742]) {
    // Raised dusty ridges flanking each tire rut (in bump map)
    for (const side of [-1, 1]) {
      const rx = tx + side * 40;
      const bermG = kr.createLinearGradient(rx - 18, 0, rx + 18, 0);
      bermG.addColorStop(0, 'rgba(176,142,102,0)');
      bermG.addColorStop(0.5, 'rgba(182,148,106,0.28)');
      bermG.addColorStop(1, 'rgba(176,142,102,0)');
      kr.fillStyle = bermG;
      kr.fillRect(rx - 18, 0, 36, 1024);

      const bermB = krB.createLinearGradient(rx - 16, 0, rx + 16, 0);
      bermB.addColorStop(0, 'rgba(128,128,128,0)');
      bermB.addColorStop(0.5, 'rgba(195,195,195,0.45)');
      bermB.addColorStop(1, 'rgba(128,128,128,0)');
      krB.fillStyle = bermB;
      krB.fillRect(rx - 16, 0, 32, 1024);
    }

    // Sunken darkened tire rut track
    const tg = kr.createLinearGradient(tx - 38, 0, tx + 38, 0);
    tg.addColorStop(0, 'rgba(78,54,32,0)');
    tg.addColorStop(0.32, 'rgba(78,54,32,0.42)');
    tg.addColorStop(0.5, 'rgba(66,44,26,0.62)');
    tg.addColorStop(0.68, 'rgba(78,54,32,0.42)');
    tg.addColorStop(1, 'rgba(78,54,32,0)');
    kr.fillStyle = tg;
    kr.fillRect(tx - 38, 0, 76, 1024);

    // Subtle organic tire tread ripples inside rut
    krB.fillStyle = 'rgba(34,34,34,0.58)';
    krB.fillRect(tx - 28, 0, 56, 1024);
    krR.fillStyle = 'rgba(148,148,148,0.5)';
    krR.fillRect(tx - 28, 0, 56, 1024);
    for (let y = 0; y < 1024; y += 16) {
      if (rndKr() > 0.3) {
        krB.fillStyle = 'rgba(85,85,85,0.35)';
        krB.fillRect(tx - 20 + (rndKr() - 0.5) * 6, y, 40, 5);
      }
    }
  }

  // Layer D: Damp / muddy patches with lower glossy roughness
  for (let i = 0; i < 14; i++) {
    const x = 190 + rndKr() * 644;
    const y = rndKr() * 1024;
    const rx = 28 + rndKr() * 52;
    const ry = 20 + rndKr() * 44;
    const mg = kr.createRadialGradient(x, y, 4, x, y, Math.max(rx, ry));
    mg.addColorStop(0, 'rgba(68, 46, 28, 0.72)');
    mg.addColorStop(0.6, 'rgba(86, 60, 36, 0.44)');
    mg.addColorStop(1, 'rgba(86, 60, 36, 0)');
    kr.fillStyle = mg;
    kr.beginPath();
    kr.ellipse(x, y, rx, ry, rndKr() * Math.PI, 0, Math.PI * 2);
    kr.fill();

    // Damp glossy sheen in roughness map (darker = smoother/wetter)
    const mr = krR.createRadialGradient(x, y, 2, x, y, Math.max(rx, ry) * 0.85);
    mr.addColorStop(0, 'rgba(88, 88, 88, 0.85)');
    mr.addColorStop(1, 'rgba(220, 220, 220, 0)');
    krR.fillStyle = mr;
    krR.fillRect(x - rx, y - ry, rx * 2, ry * 2);
  }

  // Layer E: Potholes with inner shadow depth & raised rim
  for (let i = 0; i < 12; i++) {
    const px = 210 + rndKr() * 604;
    const py = rndKr() * 1024;
    const pr = 18 + rndKr() * 32;

    // Outer dusty raised lip
    kr.strokeStyle = 'rgba(182, 150, 108, 0.42)';
    kr.lineWidth = 4;
    kr.beginPath();
    kr.ellipse(px, py, pr * 1.12, pr * 0.86, rndKr() * Math.PI, 0, Math.PI * 2);
    kr.stroke();

    // Dark recessed pothole shadow bowl
    const pg = kr.createRadialGradient(px - pr * 0.16, py - pr * 0.14, 2, px, py, pr);
    pg.addColorStop(0, 'rgba(38, 26, 16, 0.88)');
    pg.addColorStop(0.55, 'rgba(64, 44, 26, 0.7)');
    pg.addColorStop(0.88, 'rgba(98, 72, 46, 0.36)');
    pg.addColorStop(1, 'rgba(98, 72, 46, 0)');
    kr.fillStyle = pg;
    kr.beginPath();
    kr.ellipse(px, py, pr, pr * 0.78, rndKr() * 0.5, 0, Math.PI * 2);
    kr.fill();

    // Deep depression in bump map
    const pb = krB.createRadialGradient(px, py, 2, px, py, pr * 1.1);
    pb.addColorStop(0, 'rgba(12, 12, 12, 0.92)');
    pb.addColorStop(0.75, 'rgba(42, 42, 42, 0.65)');
    pb.addColorStop(0.92, 'rgba(192, 192, 192, 0.55)');
    pb.addColorStop(1, 'rgba(128, 128, 128, 0)');
    krB.fillStyle = pb;
    krB.fillRect(px - pr * 1.2, py - pr * 1.2, pr * 2.4, pr * 2.4);
  }

  // Layer F: Scattered gravel, pebbles & brick chips (ইটের খোয়া) with bump relief
  for (let i = 0; i < 3200; i++) {
    const x = rndKr() * 1024;
    const y = rndKr() * 1024;
    const sz = 1.6 + rndKr() * 5.8;
    const brick = rndKr() > 0.86;
    const lightPebble = rndKr() > 0.65;
    if (brick) {
      kr.fillStyle = `rgba(${156 + Math.floor(rndKr() * 34)}, ${82 + Math.floor(rndKr() * 24)}, ${54 + Math.floor(rndKr() * 18)}, 0.82)`;
    } else if (lightPebble) {
      kr.fillStyle = `rgba(${168 + Math.floor(rndKr() * 32)}, ${146 + Math.floor(rndKr() * 28)}, ${118 + Math.floor(rndKr() * 24)}, ${0.42 + rndKr() * 0.35})`;
    } else {
      kr.fillStyle = `rgba(${104 + Math.floor(rndKr() * 48)}, ${78 + Math.floor(rndKr() * 38)}, ${52 + Math.floor(rndKr() * 28)}, ${0.34 + rndKr() * 0.42})`;
    }
    kr.fillRect(x, y, sz, sz * (0.55 + rndKr() * 0.85));
    const bv = Math.floor(110 + rndKr() * 130);
    krB.fillStyle = `rgb(${bv},${bv},${bv})`;
    krB.fillRect(x, y, sz, sz);
  }

  // Layer G: Dry fallen leaves & straw flecks concentrated near feathered road shoulders
  for (let i = 0; i < 380; i++) {
    const onLeft = rndKr() > 0.5;
    const edgeDist = Math.pow(rndKr(), 1.6) * 230;
    const lx = onLeft ? 20 + edgeDist : 1004 - edgeDist;
    const ly = rndKr() * 1024;
    kr.save();
    kr.translate(lx, ly);
    kr.rotate(rndKr() * Math.PI * 2);
    kr.fillStyle =
      rndKr() > 0.45
        ? `rgba(${132 + Math.floor(rndKr() * 38)}, ${96 + Math.floor(rndKr() * 26)}, ${44 + Math.floor(rndKr() * 20)}, 0.78)`
        : `rgba(${168 + Math.floor(rndKr() * 30)}, ${134 + Math.floor(rndKr() * 24)}, ${68 + Math.floor(rndKr() * 20)}, 0.72)`;
    kr.beginPath();
    kr.ellipse(0, 0, 4 + rndKr() * 6, 1.8 + rndKr() * 2.2, 0, 0, Math.PI * 2);
    kr.fill();
    kr.restore();
  }

  const kachaRoadMap = track(configureTex(krC, true, maxAnisotropy, 1, 18));
  const kachaRoadBump = track(configureTex(krBC, false, maxAnisotropy, 1, 18));
  const kachaRoadRough = track(configureTex(krRC, false, maxAnisotropy, 1, 18));

  // 9. LIGHT-REDDISH HILL STRATA (হালকা লাল পাহাড়)
  const [rhC, rh] = makeCanvas(512, 512);
  const [rhBC, rhB] = makeCanvas(512, 512);
  rh.fillStyle = '#c57e63'; // soft light-reddish terracotta clay
  rh.fillRect(0, 0, 512, 512);
  rhB.fillStyle = '#808080';
  rhB.fillRect(0, 0, 512, 512);

  const rndRh = seededRand(1211);
  for (let y = 0; y < 512; y += 8) {
    const wave = Math.sin(y * 0.05) * 16;
    const tone = rndRh();
    const r = Math.floor(178 + tone * 36);
    const g = Math.floor(108 + tone * 32);
    const b = Math.floor(82 + tone * 26);
    rh.fillStyle = `rgba(${r}, ${g}, ${b}, 0.55)`;
    rh.fillRect(0, y + wave * 0.25, 512, 8 + rndRh() * 8);
    const bv = Math.floor(70 + tone * 115);
    rhB.fillStyle = `rgba(${bv},${bv},${bv},0.6)`;
    rhB.fillRect(0, y, 512, 9);
  }
  // Occasional green moss / dry grass streaks on hill face
  for (let i = 0; i < 65; i++) {
    rh.fillStyle = `rgba(92, 108, 62, ${0.18 + rndRh() * 0.24})`;
    rh.beginPath();
    rh.ellipse(rndRh() * 512, rndRh() * 512, 18 + rndRh() * 44, 6 + rndRh() * 14, rndRh() * 0.4, 0, Math.PI * 2);
    rh.fill();
  }
  const redHillMap = track(configureTex(rhC, true, maxAnisotropy, 3, 2));
  const redHillBump = track(configureTex(rhBC, false, maxAnisotropy, 3, 2));

  // 10. RURAL GRASS / PADDY PLAIN
  const [gpC, gp] = makeCanvas(512, 512);
  const [gpBC, gpB] = makeCanvas(512, 512);
  gp.fillStyle = '#5e7640';
  gp.fillRect(0, 0, 512, 512);
  gpB.fillStyle = '#808080';
  gpB.fillRect(0, 0, 512, 512);
  const rndGp = seededRand(1409);
  for (let i = 0; i < 900; i++) {
    const x = rndGp() * 512;
    const y = rndGp() * 512;
    const r = 4 + rndGp() * 22;
    const dry = rndGp() > 0.7;
    gp.fillStyle = dry
      ? `rgba(${132 + Math.floor(rndGp() * 24)}, ${118 + Math.floor(rndGp() * 20)}, ${68 + Math.floor(rndGp() * 18)}, 0.28)`
      : `rgba(${74 + Math.floor(rndGp() * 34)}, ${102 + Math.floor(rndGp() * 38)}, ${46 + Math.floor(rndGp() * 20)}, 0.34)`;
    gp.beginPath();
    gp.arc(x, y, r, 0, Math.PI * 2);
    gp.fill();
    const bv = Math.floor(85 + rndGp() * 90);
    gpB.fillStyle = `rgba(${bv},${bv},${bv},0.35)`;
    gpB.beginPath();
    gpB.arc(x, y, r * 0.7, 0, Math.PI * 2);
    gpB.fill();
  }
  const grassPlainMap = track(configureTex(gpC, true, maxAnisotropy, 6, 6));
  const grassPlainBump = track(configureTex(gpBC, false, maxAnisotropy, 6, 6));

  // 11. CORRUGATED TIN ROOF
  const [ctC, ct] = makeCanvas(256, 256);
  const [ctBC, ctB] = makeCanvas(256, 256);
  for (let x = 0; x < 256; x += 16) {
    const g = ct.createLinearGradient(x, 0, x + 16, 0);
    g.addColorStop(0, '#727b7e');
    g.addColorStop(0.5, '#adb6b9');
    g.addColorStop(1, '#636b6e');
    ct.fillStyle = g;
    ct.fillRect(x, 0, 16, 256);

    const bg = ctB.createLinearGradient(x, 0, x + 16, 0);
    bg.addColorStop(0, '#303030');
    bg.addColorStop(0.5, '#e8e8e8');
    bg.addColorStop(1, '#303030');
    ctB.fillStyle = bg;
    ctB.fillRect(x, 0, 16, 256);
  }
  paintRustAndDust(ct, ctB, null, 256, 256, 1601, 0.55, 0.12);
  const corrugatedTinMap = track(configureTex(ctC, true, maxAnisotropy, 2, 2));
  const corrugatedTinBump = track(configureTex(ctBC, false, maxAnisotropy, 2, 2));

  // 12. THATCH ROOF
  const [thC, th] = makeCanvas(256, 256);
  th.fillStyle = '#9a804d';
  th.fillRect(0, 0, 256, 256);
  const rndTh = seededRand(1777);
  for (let i = 0; i < 650; i++) {
    const x = rndTh() * 256;
    const y = rndTh() * 256;
    th.strokeStyle = `rgba(${110 + Math.floor(rndTh() * 68)}, ${88 + Math.floor(rndTh() * 52)}, ${42 + Math.floor(rndTh() * 28)}, 0.72)`;
    th.lineWidth = 1.6;
    th.beginPath();
    th.moveTo(x, y);
    th.lineTo(x + (rndTh() - 0.5) * 14, y + 18 + rndTh() * 22);
    th.stroke();
  }
  const thatchRoofMap = track(configureTex(thC, true, maxAnisotropy, 2, 2));

  // 13. TREE BARK
  const [bkC, bk] = makeCanvas(256, 256);
  const [bkBC, bkB] = makeCanvas(256, 256);
  bk.fillStyle = '#4e3c2d';
  bk.fillRect(0, 0, 256, 256);
  bkB.fillStyle = '#707070';
  bkB.fillRect(0, 0, 256, 256);
  const rndBk = seededRand(1901);
  for (let i = 0; i < 160; i++) {
    const x = rndBk() * 256;
    const y = rndBk() * 256;
    const w = 3 + rndBk() * 10;
    const h = 30 + rndBk() * 80;
    bk.fillStyle = rndBk() > 0.5 ? 'rgba(42,30,22,0.55)' : 'rgba(104,84,64,0.35)';
    bk.fillRect(x, y, w, h);
    bkB.fillStyle = rndBk() > 0.5 ? '#303030' : '#c0c0c0';
    bkB.fillRect(x, y, w, h);
  }
  const barkMap = track(configureTex(bkC, true, maxAnisotropy, 1, 2));
  const barkBump = track(configureTex(bkBC, false, maxAnisotropy, 1, 2));

  // 14. CONTACT SHADOW
  const [csC, cs] = makeCanvas(256, 256);
  const csg = cs.createRadialGradient(128, 128, 20, 128, 128, 124);
  csg.addColorStop(0, 'rgba(12, 10, 8, 0.72)');
  csg.addColorStop(0.55, 'rgba(18, 14, 10, 0.42)');
  csg.addColorStop(1, 'rgba(18, 14, 10, 0)');
  cs.fillStyle = csg;
  cs.fillRect(0, 0, 256, 256);
  const contactShadowMap = track(configureTex(csC, true, maxAnisotropy, 1, 1, false));

  // 15. DUST PUFF
  const [dpC, dp] = makeCanvas(128, 128);
  const dpg = dp.createRadialGradient(64, 64, 4, 64, 64, 60);
  dpg.addColorStop(0, 'rgba(196, 162, 120, 0.75)');
  dpg.addColorStop(0.55, 'rgba(176, 142, 102, 0.35)');
  dpg.addColorStop(1, 'rgba(176, 142, 102, 0)');
  dp.fillStyle = dpg;
  dp.fillRect(0, 0, 128, 128);
  const dustPuffMap = track(configureTex(dpC, true, maxAnisotropy, 1, 1, false));

  // 15a. BILLOWING DIESEL SMOKE PUFF (multi-lobe alpha-feathered neutral white tinted per sprite)
  const [dsC, ds] = makeCanvas(128, 128);
  ds.clearRect(0, 0, 128, 128);
  const smokeLobes: [number, number, number, number][] = [
    [64, 64, 46, 0.72],
    [46, 56, 32, 0.56],
    [82, 58, 30, 0.54],
    [54, 80, 31, 0.52],
    [76, 78, 29, 0.48],
    [64, 44, 28, 0.46],
    [38, 72, 22, 0.34],
    [88, 70, 22, 0.32],
    [62, 62, 58, 0.24],
  ];
  for (const [lx, ly, lr, la] of smokeLobes) {
    const sg = ds.createRadialGradient(lx, ly, 2, lx, ly, lr);
    sg.addColorStop(0, `rgba(255, 255, 255, ${la})`);
    sg.addColorStop(0.45, `rgba(235, 238, 242, ${la * 0.68})`);
    sg.addColorStop(0.78, `rgba(210, 215, 222, ${la * 0.24})`);
    sg.addColorStop(1, 'rgba(200, 205, 212, 0)');
    ds.fillStyle = sg;
    ds.beginPath();
    ds.arc(lx, ly, lr, 0, Math.PI * 2);
    ds.fill();
  }
  const dieselSmokeMap = track(configureTex(dsC, true, maxAnisotropy, 1, 1, false));

  // 15a-rim. SUBTLE RIM-LIT SMOKE HALO (keeps billowing diesel plumes readable at night without washing out core)
  const [drC, dr] = makeCanvas(128, 128);
  dr.clearRect(0, 0, 128, 128);
  const rimGrad = dr.createRadialGradient(64, 62, 16, 64, 64, 60);
  rimGrad.addColorStop(0, 'rgba(255, 255, 255, 0)');
  rimGrad.addColorStop(0.42, 'rgba(255, 255, 255, 0.22)');
  rimGrad.addColorStop(0.68, 'rgba(255, 255, 255, 0.58)');
  rimGrad.addColorStop(0.86, 'rgba(255, 255, 255, 0.20)');
  rimGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  dr.fillStyle = rimGrad;
  dr.beginPath();
  dr.arc(64, 64, 60, 0, Math.PI * 2);
  dr.fill();
  // Soften silhouette into wispy lobes
  const rimLobes: [number, number, number][] = [
    [42, 48, 24],
    [84, 52, 22],
    [48, 84, 22],
    [82, 82, 20],
  ];
  for (const [lx, ly, lr] of rimLobes) {
    const lg = dr.createRadialGradient(lx, ly, 4, lx, ly, lr);
    lg.addColorStop(0, 'rgba(255, 255, 255, 0.16)');
    lg.addColorStop(0.7, 'rgba(255, 255, 255, 0.12)');
    lg.addColorStop(1, 'rgba(255, 255, 255, 0)');
    dr.fillStyle = lg;
    dr.beginPath();
    dr.arc(lx, ly, lr, 0, Math.PI * 2);
    dr.fill();
  }
  const dieselSmokeRimMap = track(configureTex(drC, true, maxAnisotropy, 1, 1, false));

  // 15b. SOFT RADIAL GLOW SPRITE (headlight halo, brake glow, tea-stall lantern)
  const [gsC, gs] = makeCanvas(128, 128);
  const gsg = gs.createRadialGradient(64, 64, 2, 64, 64, 62);
  gsg.addColorStop(0, 'rgba(255, 255, 255, 1.0)');
  gsg.addColorStop(0.22, 'rgba(255, 255, 255, 0.72)');
  gsg.addColorStop(0.55, 'rgba(255, 255, 255, 0.22)');
  gsg.addColorStop(1, 'rgba(255, 255, 255, 0)');
  gs.fillStyle = gsg;
  gs.fillRect(0, 0, 128, 128);
  const glowSpriteMap = track(configureTex(gsC, true, maxAnisotropy, 1, 1, false));

  // 15c. HEADLIGHT BEAM CONE GRADIENT (bright at lamp UV.y=1, smoothly fades forward to UV.y=0)
  const [bcC, bc] = makeCanvas(128, 256);
  const bcg = bc.createLinearGradient(0, 0, 0, 256);
  bcg.addColorStop(0, 'rgba(255, 245, 212, 0.85)');
  bcg.addColorStop(0.25, 'rgba(255, 240, 198, 0.42)');
  bcg.addColorStop(0.65, 'rgba(255, 232, 180, 0.12)');
  bcg.addColorStop(1, 'rgba(255, 224, 165, 0)');
  bc.fillStyle = bcg;
  bc.fillRect(0, 0, 128, 256);
  const beamConeMap = track(configureTex(bcC, true, maxAnisotropy, 1, 1, false));

  // 16. DESTINATION BOARD & LICENSE PLATE
  const destinationBoardMap = track(
    createSignTexture('ঢাকা → দিনাজপুর', 'মিরপুর • সাভার • আশুলিয়া • সিরাজগঞ্জ • রংপুর', '#1b271e', '#f5e6b3', '#e0a93b', maxAnisotropy, true)
  );
  const licensePlateMap = track(
    createSignTexture('ঢাকা মেট্রো-ব', '১১-০৮৭২', '#e4d8b8', '#1f231e', '#3a2d24', maxAnisotropy, true)
  );

  // 17. DASHBOARD GAUGE
  const [dgC, dg] = makeCanvas(512, 128);
  dg.fillStyle = '#20231e';
  dg.fillRect(0, 0, 512, 128);
  for (const [cx, label, max] of [
    [110, 'কি.মি.', 120],
    [260, 'RPM', 6],
    [405, 'জ্বালানি', 100],
  ] as const) {
    dg.fillStyle = '#141714';
    dg.beginPath();
    dg.arc(cx, 66, 48, 0, Math.PI * 2);
    dg.fill();
    dg.strokeStyle = '#9d8962';
    dg.lineWidth = 3;
    dg.stroke();
    for (let i = 0; i <= 8; i++) {
      const a = Math.PI * 0.78 + (i / 8) * Math.PI * 1.44;
      dg.strokeStyle = i >= 7 && max === 6 ? '#c84b38' : '#d8ccb0';
      dg.lineWidth = 2;
      dg.beginPath();
      dg.moveTo(cx + Math.cos(a) * 33, 66 + Math.sin(a) * 33);
      dg.lineTo(cx + Math.cos(a) * 42, 66 + Math.sin(a) * 42);
      dg.stroke();
    }
    dg.fillStyle = '#d4c39e';
    dg.font = '600 14px "Hind Siliguri", sans-serif';
    dg.textAlign = 'center';
    dg.fillText(label, cx, 94);
  }
  const dashboardGaugeMap = track(configureTex(dgC, true, maxAnisotropy, 1, 1, false));

  // 18. AUTHENTIC CHECKERED LUNGI PATTERNS
  const lungiPalettes = [
    ['#284b7a', '#d8d2c2', '#1b2c44'],
    ['#7d2c2a', '#e0c68c', '#4a1b19'],
    ['#2d5e43', '#c7d3b4', '#183324'],
    ['#4f3b69', '#d9d0c0', '#2b1f3b'],
    ['#8f5724', '#ecd3a4', '#4e2e12'],
    ['#245c63', '#d9d6c8', '#153438'],
    ['#633e2b', '#c9b498', '#332016'],
    ['#364935', '#dfd7be', '#202d20'],
  ];
  const lungiMaps = lungiPalettes.map(([base, stripe1, stripe2]) => {
    const [lc, lx] = makeCanvas(128, 128);
    lx.fillStyle = base;
    lx.fillRect(0, 0, 128, 128);
    lx.fillStyle = stripe1;
    for (let i = 0; i < 128; i += 32) {
      lx.fillRect(i, 0, 5, 128);
      lx.fillRect(0, i, 128, 5);
    }
    lx.fillStyle = stripe2;
    for (let i = 16; i < 128; i += 32) {
      lx.fillRect(i, 0, 7, 128);
      lx.fillRect(0, i, 128, 7);
    }
    return track(configureTex(lc, true, maxAnisotropy, 2, 1));
  });

  return {
    busSideMap,
    busSideBump,
    busSideRough,
    busFrontMap,
    busRearMap,
    rustMetalMap,
    rustMetalBump,
    rustMetalRough,
    windshieldCrackMap,
    windshieldCrackBump,
    tireTreadMap,
    tireTreadBump,
    seatWovenMap,
    seatWovenBump,
    kachaRoadMap,
    kachaRoadBump,
    kachaRoadRough,
    redHillMap,
    redHillBump,
    grassPlainMap,
    grassPlainBump,
    corrugatedTinMap,
    corrugatedTinBump,
    thatchRoofMap,
    barkMap,
    barkBump,
    contactShadowMap,
    dustPuffMap,
    dieselSmokeMap,
    dieselSmokeRimMap,
    glowSpriteMap,
    beamConeMap,
    destinationBoardMap,
    licensePlateMap,
    dashboardGaugeMap,
    lungiMaps,
    dispose: () => {
      for (const t of allTex) t.dispose();
    },
  };
}
