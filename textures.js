// Sinh texture thủ tục riêng cho từng bản đồ bằng CanvasTexture (nhẹ, không cần file ảnh ngoài)
export function createGameTextures(THREE) {
  function makeCanvasTexture(width, height, drawFn, repeatX = 1, repeatY = 1) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    drawFn(ctx, width, height);

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.encoding = THREE.sRGBEncoding;
    tex.needsUpdate = true;
    return tex;
  }

  // --- MAP 1: ĐƯỜNG & DRIFT ---
  const map1GroundTex = makeCanvasTexture(
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#3b7a57';
      ctx.fillRect(0, 0, w, h);

      for (let i = 0; i < 3200; i++) {
        const x = Math.random() * w;
        const y = Math.random() * h;
        ctx.fillStyle = Math.random() > 0.5 ? '#458a64' : '#2f6547';
        ctx.fillRect(x, y, 2, 4);
      }
    },
    65,
    65
  );

  const map1RoadTex = makeCanvasTexture(
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#252930';
      ctx.fillRect(0, 0, w, h);

      for (let i = 0; i < 2400; i++) {
        const x = Math.random() * w;
        const y = Math.random() * h;
        const v = 30 + Math.floor(Math.random() * 26);
        ctx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
        ctx.fillRect(x, y, 2, 2);
      }

      ctx.fillStyle = 'rgba(248, 250, 252, 0.28)';
      ctx.fillRect(10, 0, 6, h);
      ctx.fillRect(w - 16, 0, 6, h);
    },
    1,
    90
  );

  const map1PadTex = makeCanvasTexture(
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#2c313b';
      ctx.fillRect(0, 0, w, h);

      ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
      ctx.lineWidth = 2;
      for (let p = 0; p <= w; p += 32) {
        ctx.beginPath();
        ctx.moveTo(p, 0);
        ctx.lineTo(p, h);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(0, p);
        ctx.lineTo(w, p);
        ctx.stroke();
      }

      for (let i = 0; i < 1500; i++) {
        const x = Math.random() * w;
        const y = Math.random() * h;
        ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
        ctx.fillRect(x, y, 2, 2);
      }
    },
    14,
    18
  );

  const map1RampTex = makeCanvasTexture(
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#334155';
      ctx.fillRect(0, 0, w, h);

      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(0, 0, 22, h);
      ctx.fillRect(w - 22, 0, 22, h);

      ctx.fillStyle = '#1e293b';
      for (let y = 12; y < h; y += 24) {
        ctx.fillRect(28, y, w - 56, 7);
      }
    },
    1,
    3
  );

  const map1BarrelTex = makeCanvasTexture(
    128,
    128,
    (ctx, w, h) => {
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(0, 0, w, h);

      ctx.fillStyle = '#991b1b';
      ctx.fillRect(0, h * 0.22, w, 10);
      ctx.fillRect(0, h * 0.72, w, 10);

      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.fillRect(0, h * 0.44, w, 14);
    },
    1,
    1
  );

  // --- MAP 2: DỐC BAY ARENA ---
  const map2GroundTex = makeCanvasTexture(
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#295749';
      ctx.fillRect(0, 0, w, h);

      for (let i = 0; i < 2600; i++) {
        const x = Math.random() * w;
        const y = Math.random() * h;
        ctx.fillStyle = Math.random() > 0.5 ? '#336b5a' : '#1e4237';
        ctx.fillRect(x, y, 3, 3);
      }
    },
    65,
    65
  );

  const map2FloorTex = makeCanvasTexture(
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(0, 0, w, h);

      ctx.strokeStyle = 'rgba(56, 189, 248, 0.2)';
      ctx.lineWidth = 2;
      for (let p = 0; p <= w; p += 64) {
        ctx.beginPath();
        ctx.moveTo(p, 0);
        ctx.lineTo(p, h);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(0, p);
        ctx.lineTo(w, p);
        ctx.stroke();
      }

      ctx.fillStyle = 'rgba(245, 158, 11, 0.35)';
      ctx.fillRect(w * 0.5 - 4, 0, 8, h);
    },
    16,
    22
  );

  const map2RampTex = makeCanvasTexture(
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, w, h);

      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 8;
      for (let y = 36; y < h; y += 52) {
        ctx.beginPath();
        ctx.moveTo(36, y + 18);
        ctx.lineTo(w * 0.5, y);
        ctx.lineTo(w - 36, y + 18);
        ctx.stroke();
      }
    },
    1,
    3
  );

  const map2BarrelTex = makeCanvasTexture(
    128,
    128,
    (ctx, w, h) => {
      ctx.fillStyle = '#f97316';
      ctx.fillRect(0, 0, w, h);

      ctx.fillStyle = '#0f172a';
      for (let i = -h; i < w + h; i += 24) {
        ctx.beginPath();
        ctx.moveTo(i, h * 0.35);
        ctx.lineTo(i + 12, h * 0.35);
        ctx.lineTo(i + 24, h * 0.65);
        ctx.lineTo(i + 12, h * 0.65);
        ctx.closePath();
        ctx.fill();
      }
    },
    1,
    1
  );

  // --- MAP 3: BÃI PHUY CÔNG NGHIỆP ---
  const map3GroundTex = makeCanvasTexture(
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#8b7a56';
      ctx.fillRect(0, 0, w, h);

      for (let i = 0; i < 3500; i++) {
        const x = Math.random() * w;
        const y = Math.random() * h;
        ctx.fillStyle = Math.random() > 0.5 ? '#9c8a64' : '#736343';
        ctx.fillRect(x, y, 2, 2);
      }
    },
    70,
    70
  );

  const map3YardTex = makeCanvasTexture(
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#38383e';
      ctx.fillRect(0, 0, w, h);

      for (let i = 0; i < 2200; i++) {
        const x = Math.random() * w;
        const y = Math.random() * h;
        const c = 48 + Math.floor(Math.random() * 26);
        ctx.fillStyle = `rgb(${c},${c},${c + 4})`;
        ctx.fillRect(x, y, 3, 2);
      }

      ctx.strokeStyle = 'rgba(234, 179, 8, 0.25)';
      ctx.lineWidth = 4;
      ctx.strokeRect(8, 8, w - 16, h - 16);
    },
    12,
    16
  );

  const map3BarrelTex = makeCanvasTexture(
    128,
    128,
    (ctx, w, h) => {
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(0, 0, w, h);

      ctx.fillStyle = '#fef08a';
      ctx.fillRect(0, h * 0.42, w, h * 0.16);

      ctx.fillStyle = '#18181b';
      ctx.fillRect(0, h * 0.16, w, 8);
      ctx.fillRect(0, h * 0.78, w, 8);
    },
    1,
    1
  );

  const metalRibTex = makeCanvasTexture(
    128,
    128,
    (ctx, w, h) => {
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(0, 0, w, h);

      ctx.fillStyle = 'rgba(15, 23, 42, 0.2)';
      for (let y = 6; y < h; y += 16) {
        ctx.fillRect(0, y, w, 5);
      }

      ctx.strokeStyle = 'rgba(15, 23, 42, 0.28)';
      ctx.lineWidth = 3;
      ctx.strokeRect(2, 2, w - 4, h - 4);
    },
    2,
    2
  );

  const carBodyTex = makeCanvasTexture(
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(0, 0, w, h);

      ctx.fillStyle = '#dc2626';
      ctx.fillRect(w * 0.36, 0, w * 0.08, h);
      ctx.fillRect(w * 0.56, 0, w * 0.08, h);

      ctx.fillStyle = '#0f172a';
      ctx.fillRect(w * 0.34, 0, w * 0.02, h);
      ctx.fillRect(w * 0.64, 0, w * 0.02, h);
    },
    1,
    1
  );

  const tireTex = makeCanvasTexture(
    128,
    128,
    (ctx, w, h) => {
      ctx.fillStyle = '#18181b';
      ctx.fillRect(0, 0, w, h);

      ctx.fillStyle = '#27272a';
      for (let x = 0; x < w; x += 16) {
        ctx.fillRect(x, 0, 7, h);
      }
    },
    6,
    1
  );

  // --- MAP 4: ĐƯỜNG ĐUA NEON ---
  const map4GroundTex = makeCanvasTexture(
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, w, h);

      ctx.strokeStyle = 'rgba(56, 189, 248, 0.14)';
      ctx.lineWidth = 2;
      for (let p = 0; p <= w; p += 64) {
        ctx.beginPath();
        ctx.moveTo(p, 0);
        ctx.lineTo(p, h);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(0, p);
        ctx.lineTo(w, p);
        ctx.stroke();
      }
    },
    65,
    65
  );

  const map4FloorTex = makeCanvasTexture(
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#131b2e';
      ctx.fillRect(0, 0, w, h);

      ctx.strokeStyle = 'rgba(168, 85, 247, 0.28)';
      ctx.lineWidth = 3;
      ctx.strokeRect(4, 4, w - 8, h - 8);

      ctx.strokeStyle = 'rgba(34, 211, 238, 0.18)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(w * 0.5, 0);
      ctx.lineTo(w * 0.5, h);
      ctx.stroke();
    },
    14,
    18
  );

  const map4RampTex = makeCanvasTexture(
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#1e1b4b';
      ctx.fillRect(0, 0, w, h);

      ctx.fillStyle = '#22d3ee';
      ctx.fillRect(0, 0, 18, h);
      ctx.fillRect(w - 18, 0, 18, h);

      ctx.strokeStyle = '#e879f9';
      ctx.lineWidth = 5;
      for (let y = 24; y < h; y += 36) {
        ctx.beginPath();
        ctx.moveTo(26, y);
        ctx.lineTo(w - 26, y);
        ctx.stroke();
      }
    },
    1,
    3
  );

  // --- MAP 5: SÂN SLALOM THỬ THÁCH ---
  const map5GroundTex = makeCanvasTexture(
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#475569';
      ctx.fillRect(0, 0, w, h);

      for (let i = 0; i < 2500; i++) {
        const x = Math.random() * w;
        const y = Math.random() * h;
        ctx.fillStyle = Math.random() > 0.5 ? '#526075' : '#3b4759';
        ctx.fillRect(x, y, 2, 2);
      }
    },
    65,
    65
  );

  const map5FloorTex = makeCanvasTexture(
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#27272a';
      ctx.fillRect(0, 0, w, h);

      ctx.fillStyle = 'rgba(250, 204, 21, 0.14)';
      for (let y = 0; y < h; y += 64) {
        ctx.fillRect(0, y, w, 8);
      }
    },
    12,
    16
  );

  return {
    map1GroundTex,
    map1RoadTex,
    map1PadTex,
    map1RampTex,
    map1BarrelTex,
    map2GroundTex,
    map2FloorTex,
    map2RampTex,
    map2BarrelTex,
    map3GroundTex,
    map3YardTex,
    map3BarrelTex,
    map4GroundTex,
    map4FloorTex,
    map4RampTex,
    map5GroundTex,
    map5FloorTex,
    metalRibTex,
    carBodyTex,
    tireTex
  };
}