(() => {
  const $ = (id) => document.getElementById(id);
  const canvas = $('gl');
  const body = document.body;
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, preserveDrawingBuffer: true });

  if (!gl) {
    body.textContent = 'WebGL2 is required.';
    return;
  }

  const TEXT_COUNT = 10500;
  const LOOP_SEC = 12.0;
  const TOTAL_FRAMES = 360;
  const MAX_LINE_VERTS = 48000;
  const MAX_PT_VERTS = 14000;

  const params = new URLSearchParams(location.search);
  const cleanName = (s) => (s || '').replace(/[^A-Za-z0-9 .'-]/g, '').slice(0, 16);

  const state = {
    to: cleanName(params.get('to')),
    code: params.get('code') === '1'
  };

  function makeProgram(vs, fs) {
    const compile = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    };
    const p = gl.createProgram();
    gl.attachShader(p, compile(gl.VERTEX_SHADER, vs));
    gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    return p;
  }

  const bgProg = makeProgram(window.SHADERS.bgVert, window.SHADERS.bgFrag);
  const lineProg = makeProgram(window.SHADERS.lineVert, window.SHADERS.lineFrag);
  const ptProg = makeProgram(window.SHADERS.ptVert, window.SHADERS.ptFrag);
  const textProg = makeProgram(window.SHADERS.textVert, window.SHADERS.textFrag);

  const bgLoc = {
    time: gl.getUniformLocation(bgProg, 'u_time'),
    horizon: gl.getUniformLocation(bgProg, 'u_horizon'),
    flash: gl.getUniformLocation(bgProg, 'u_flash'),
    res: gl.getUniformLocation(bgProg, 'u_res')
  };

  const lineLoc = {
    vp: gl.getUniformLocation(lineProg, 'u_vp'),
    time: gl.getUniformLocation(lineProg, 'u_time'),
    reflect: gl.getUniformLocation(lineProg, 'u_reflect')
  };

  const ptLoc = {
    vp: gl.getUniformLocation(ptProg, 'u_vp'),
    time: gl.getUniformLocation(ptProg, 'u_time'),
    dpr: gl.getUniformLocation(ptProg, 'u_dpr'),
    reflect: gl.getUniformLocation(ptProg, 'u_reflect')
  };

  const textLoc = {
    vp: gl.getUniformLocation(textProg, 'u_vp'),
    time: gl.getUniformLocation(textProg, 'u_time'),
    dpr: gl.getUniformLocation(textProg, 'u_dpr'),
    reflect: gl.getUniformLocation(textProg, 'u_reflect')
  };

  function perspective(fov, aspect, near, far) {
    const f = 1.0 / Math.tan(fov * 0.5);
    const nf = 1.0 / (near - far);
    return new Float32Array([
      f / aspect, 0, 0, 0,
      0, f, 0, 0,
      0, 0, (far + near) * nf, -1,
      0, 0, 2 * far * near * nf, 0
    ]);
  }

  function lookAt(eye, target) {
    let zx = eye[0] - target[0], zy = eye[1] - target[1], zz = eye[2] - target[2];
    let zl = Math.hypot(zx, zy, zz) || 1;
    zx /= zl; zy /= zl; zz /= zl;

    let xx = zz, xy = 0, xz = -zx;
    let xl = Math.hypot(xx, xy, xz) || 1;
    xx /= xl; xy /= xl; xz /= xl;

    const yx = zy * xz - zz * xy;
    const yy = zz * xx - zx * xz;
    const yz = zx * xy - zy * xx;

    return new Float32Array([
      xx, yx, zx, 0,
      xy, yy, zy, 0,
      xz, yz, zz, 0,
      -(xx * eye[0] + xy * eye[1] + xz * eye[2]),
      -(yx * eye[0] + yy * eye[1] + yz * eye[2]),
      -(zx * eye[0] + zy * eye[1] + zz * eye[2]),
      1
    ]);
  }

  function mulMat4(a, b) {
    const out = new Float32Array(16);
    for (let c = 0; c < 4; c++) {
      for (let r = 0; r < 4; r++) {
        out[c * 4 + r] =
          a[r] * b[c * 4] +
          a[4 + r] * b[c * 4 + 1] +
          a[8 + r] * b[c * 4 + 2] +
          a[12 + r] * b[c * 4 + 3];
      }
    }
    return out;
  }

  function projectY(vp, x, y, z) {
    const py = vp[1] * x + vp[5] * y + vp[9] * z + vp[13];
    const pw = vp[3] * x + vp[7] * y + vp[11] * z + vp[15];
    return (py / pw) * 0.5 + 0.5;
  }

  function sampleText(lines, count, widthScale, heightScale, centerY) {
    const off = document.createElement('canvas');
    off.width = 1000;
    off.height = 560;
    const ctx = off.getContext('2d');
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, off.width, off.height);
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (const l of lines) {
      ctx.font = l.font;
      ctx.fillText(l.text, off.width * 0.5, l.y);
    }

    const px = ctx.getImageData(0, 0, off.width, off.height).data;
    const pts = [];
    for (let y = 0; y < off.height; y += 2) {
      for (let x = 0; x < off.width; x += 2) {
        if (px[(y * off.width + x) * 4] > 120) {
          const nx = (x / off.width - 0.5) * widthScale;
          const ny = (0.5 - y / off.height) * heightScale + centerY;
          pts.push(nx, ny);
        }
      }
    }

    const out = new Float32Array(count * 3);
    const total = Math.max(1, pts.length / 2);
    for (let i = 0; i < count; i++) {
      const idx = ((i * 7919) % total) * 2;
      out[i * 3] = pts[idx] + (Math.random() - 0.5) * 0.024;
      out[i * 3 + 1] = pts[idx + 1] + (Math.random() - 0.5) * 0.024;
      out[i * 3 + 2] = (Math.random() - 0.5) * 0.18;
    }
    return out;
  }

  const bgVao = gl.createVertexArray();
  const textVao = gl.createVertexArray();
  gl.bindVertexArray(textVao);

  function uploadAttrib(loc, data, size) {
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
    return buf;
  }

  uploadAttrib(0, sampleText([{ text: '3', font: '900 310px Georgia, serif', y: 270 }], TEXT_COUNT, 7.2, 4.4, 6.2), 3);
  uploadAttrib(1, sampleText([{ text: '2', font: '900 310px Georgia, serif', y: 270 }], TEXT_COUNT, 7.2, 4.4, 6.2), 3);
  uploadAttrib(2, sampleText([{ text: '1', font: '900 310px Georgia, serif', y: 270 }], TEXT_COUNT, 7.2, 4.4, 6.2), 3);

  const finalBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, finalBuf);
  gl.enableVertexAttribArray(3);
  gl.vertexAttribPointer(3, 3, gl.FLOAT, false, 0, 0);

  const textRand = new Float32Array(TEXT_COUNT * 4);
  for (let i = 0; i < TEXT_COUNT; i++) {
    textRand[i * 4] = Math.random();
    textRand[i * 4 + 1] = Math.random();
    textRand[i * 4 + 2] = Math.random();
    textRand[i * 4 + 3] = i / TEXT_COUNT;
  }
  uploadAttrib(4, textRand, 4);

  let finalPts = null;

  function buildText(name) {
    const lines = [
      { text: 'Happy New Year', font: '700 84px Georgia, serif', y: 125 },
      { text: '2027', font: '900 240px Georgia, serif', y: 310 }
    ];
    if (name) {
      const fs = name.length > 10 ? 54 : 68;
      lines.push({ text: name.toUpperCase(), font: `800 ${fs}px system-ui, sans-serif`, y: 465 });
    }
    finalPts = sampleText(lines, TEXT_COUNT, 10.2, 6.1, 5.25);
    gl.bindBuffer(gl.ARRAY_BUFFER, finalBuf);
    gl.bufferData(gl.ARRAY_BUFFER, finalPts, gl.STATIC_DRAW);
  }
  buildText(state.to);

  const lineVao = gl.createVertexArray();
  gl.bindVertexArray(lineVao);
  const lineBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, lineBuf);
  const lineData = new Float32Array(MAX_LINE_VERTS * 7);
  gl.bufferData(gl.ARRAY_BUFFER, lineData.byteLength, gl.DYNAMIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 28, 12);

  const ptVao = gl.createVertexArray();
  gl.bindVertexArray(ptVao);
  const ptBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, ptBuf);
  const ptData = new Float32Array(MAX_PT_VERTS * 8);
  gl.bufferData(gl.ARRAY_BUFFER, ptData.byteLength, gl.DYNAMIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 12);
  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 32, 28);

  const PALETTES = [
    [[1.0, 0.88, 0.36], [1.0, 0.56, 0.14]],
    [[0.25, 0.94, 1.0], [0.52, 0.45, 1.0]],
    [[1.0, 0.32, 0.72], [1.0, 0.86, 0.38]],
    [[1.0, 0.96, 0.78], [0.98, 0.72, 0.22]],
    [[0.38, 1.0, 0.72], [0.22, 0.85, 1.0]],
    [[1.0, 0.42, 0.34], [1.0, 0.92, 0.52]]
  ];

  const rockets = [];
  const sparks = [];
  let skyFlash = 0;
  let rainSpawned = false;

  function launchFirework(tx, ty, tz, palIdx, style, scale = 1.0) {
    const pal = PALETTES[palIdx % PALETTES.length];
    const sx = tx * 0.7 + (Math.random() - 0.5) * 1.0;
    const sz = tz + (Math.random() - 0.5) * 0.6;
    const dur = 0.56 + Math.random() * 0.14;
    rockets.push({
      x: sx, y: 0.1, z: sz,
      sx, sz, tx, ty, tz,
      age: 0, dur,
      pal,
      style: style != null ? style : Math.floor(Math.random() * 3),
      scale,
      trail: []
    });
  }

  function explode(r) {
    const isWillow = r.style === 0;
    const isRing = r.style === 2;
    const count = Math.floor((isWillow ? 150 : 130) * r.scale);
    const [c1, c2] = r.pal;

    skyFlash = Math.min(1.0, skyFlash + 0.42 * r.scale);

    for (let i = 0; i < count; i++) {
      let dx, dy, dz, spd;
      if (isRing && i < 48) {
        const a = (i / 48) * Math.PI * 2;
        dx = Math.cos(a);
        dy = Math.sin(a) * 0.9;
        dz = (Math.random() - 0.5) * 0.18;
        spd = (7.0 + Math.random() * 0.8) * r.scale;
      } else {
        const u = Math.random();
        const v = Math.random();
        const theta = u * Math.PI * 2;
        const phi = Math.acos(2 * v - 1);
        dx = Math.sin(phi) * Math.cos(theta);
        dy = Math.sin(phi) * Math.sin(theta);
        dz = Math.cos(phi);
        spd = (isWillow ? 4.8 + Math.random() * 3.8 : 5.8 + Math.random() * 3.6) * r.scale;
      }

      const mix = Math.random();
      sparks.push({
        x: r.tx, y: r.ty, z: r.tz,
        vx: dx * spd, vy: dy * spd, vz: dz * spd,
        r: c1[0] * (1 - mix) + c2[0] * mix,
        g: c1[1] * (1 - mix) + c2[1] * mix,
        b: c1[2] * (1 - mix) + c2[2] * mix,
        age: 0,
        life: isWillow ? 2.1 + Math.random() * 0.65 : 1.45 + Math.random() * 0.5,
        drag: isWillow ? 0.956 : 0.95,
        grav: isWillow ? 2.4 : 1.8,
        strobe: r.style === 1 && Math.random() > 0.35,
        size: (isWillow ? 2.6 : 3.0) * r.scale,
        trail: []
      });
    }
  }

  function spawnTextRain() {
    if (!finalPts) return;
    for (let i = 0; i < 240; i++) {
      const idx = Math.floor(Math.random() * TEXT_COUNT) * 3;
      sparks.push({
        x: finalPts[idx],
        y: finalPts[idx + 1],
        z: finalPts[idx + 2],
        vx: (Math.random() - 0.5) * 0.35,
        vy: -0.6 - Math.random() * 1.4,
        vz: (Math.random() - 0.5) * 0.25,
        r: 1.0,
        g: 0.88 + Math.random() * 0.1,
        b: 0.52 + Math.random() * 0.3,
        age: 0,
        life: 1.9 + Math.random() * 0.7,
        drag: 0.992,
        grav: 3.4 + Math.random() * 1.6,
        strobe: false,
        size: 2.4 + Math.random() * 1.2,
        trail: []
      });
    }
  }

  const CUES = [
    [0.08, -3.8, 6.6, -2.0, 0, 0, 1.25],
    [0.55, 3.8, 7.0, -2.2, 2, 1, 1.25],
    [1.15, -3.2, 7.6, -2.4, 1, 2, 1.3],
    [1.85, 3.4, 6.8, -2.0, 5, 0, 1.25],
    [2.45, 0.0, 6.2, -1.2, 3, 2, 1.6],
    [2.52, -2.6, 5.8, -1.4, 0, 0, 1.4],
    [2.52, 2.6, 5.8, -1.4, 2, 0, 1.4],
    [4.45, -4.6, 7.6, -3.2, 1, 2, 1.3],
    [4.95, 4.6, 7.8, -3.2, 2, 1, 1.3],
    [5.85, -3.4, 8.6, -3.8, 0, 0, 1.35],
    [6.45, 3.6, 8.4, -3.8, 4, 2, 1.35],
    [7.35, -4.8, 7.0, -3.0, 5, 1, 1.3],
    [7.95, 4.8, 7.2, -3.0, 3, 0, 1.35],
    [8.55, 0.0, 8.8, -4.2, 0, 2, 1.4]
  ];
  let nextCue = 0;

  function updateFireworks(dt, loopT, prevLoopT) {
    if (loopT < prevLoopT) {
      rockets.length = 0;
      sparks.length = 0;
      nextCue = 0;
      rainSpawned = false;
      skyFlash = 0;
    }

    while (nextCue < CUES.length && CUES[nextCue][0] <= loopT) {
      const c = CUES[nextCue++];
      launchFirework(c[1], c[2], c[3], c[4], c[5], c[6]);
    }

    if (!rainSpawned && loopT >= 9.2) {
      rainSpawned = true;
      spawnTextRain();
    }

    skyFlash = Math.max(0, skyFlash - dt * 1.85);

    for (let i = rockets.length - 1; i >= 0; i--) {
      const r = rockets[i];
      r.age += dt;
      const p = Math.min(1, r.age / r.dur);
      const ep = 1 - Math.pow(1 - p, 2.1);
      r.x = r.sx + (r.tx - r.sx) * p + Math.sin(p * 14) * 0.06;
      r.y = 0.1 + (r.ty - 0.1) * ep;
      r.z = r.sz + (r.tz - r.sz) * p;
      r.trail.unshift([r.x, r.y, r.z]);
      if (r.trail.length > 9) r.trail.pop();
      if (p >= 1) {
        explode(r);
        rockets.splice(i, 1);
      }
    }

    for (let i = sparks.length - 1; i >= 0; i--) {
      const s = sparks[i];
      s.age += dt;
      if (s.age >= s.life || s.y < 0.05) {
        sparks.splice(i, 1);
        continue;
      }
      s.trail.unshift([s.x, s.y, s.z]);
      if (s.trail.length > 7) s.trail.pop();
      const d = Math.pow(s.drag, dt * 60);
      s.vx *= d;
      s.vy = s.vy * d - s.grav * dt;
      s.vz *= d;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.z += s.vz * dt;
    }

    let lPtr = 0;
    let pPtr = 0;

    const pushLine = (x1, y1, z1, r1, g1, b1, a1, x2, y2, z2, r2, g2, b2, a2) => {
      if (lPtr + 14 > MAX_LINE_VERTS * 7) return;
      lineData[lPtr++] = x1; lineData[lPtr++] = y1; lineData[lPtr++] = z1;
      lineData[lPtr++] = r1; lineData[lPtr++] = g1; lineData[lPtr++] = b1; lineData[lPtr++] = a1;
      lineData[lPtr++] = x2; lineData[lPtr++] = y2; lineData[lPtr++] = z2;
      lineData[lPtr++] = r2; lineData[lPtr++] = g2; lineData[lPtr++] = b2; lineData[lPtr++] = a2;
    };

    const pushPt = (x, y, z, r, g, b, a, sz) => {
      if (pPtr + 8 > MAX_PT_VERTS * 8) return;
      ptData[pPtr++] = x; ptData[pPtr++] = y; ptData[pPtr++] = z;
      ptData[pPtr++] = r; ptData[pPtr++] = g; ptData[pPtr++] = b; ptData[pPtr++] = a;
      ptData[pPtr++] = sz;
    };

    for (const r of rockets) {
      const c = r.pal[0];
      pushPt(r.x, r.y, r.z, 1, 0.96, 0.85, 1.0, 3.8 * r.scale);
      for (let j = 0; j < r.trail.length - 1; j++) {
        const a = r.trail[j];
        const b = r.trail[j + 1];
        const f1 = 1 - j / r.trail.length;
        const f2 = 1 - (j + 1) / r.trail.length;
        pushLine(a[0], a[1], a[2], 1, 0.94, 0.75, f1 * 0.95, b[0], b[1], b[2], c[0], c[1], c[2], f2 * 0.7);
      }
    }

    for (const s of sparks) {
      const lf = 1 - s.age / s.life;
      const tw = s.strobe ? (Math.sin(s.age * 48) > 0 ? 1.0 : 0.15) : (lf < 0.35 ? 0.5 + 0.5 * Math.sin(s.age * 36) : 1.0);
      const alpha = Math.pow(lf, 0.78) * tw;

      pushPt(s.x, s.y, s.z, s.r, s.g, s.b, alpha, s.size * (0.55 + 0.45 * lf));
      for (let j = 0; j < s.trail.length - 1; j++) {
        const a = s.trail[j];
        const b = s.trail[j + 1];
        const f1 = (1 - j / s.trail.length) * alpha * 0.92;
        const f2 = (1 - (j + 1) / s.trail.length) * alpha * 0.55;
        pushLine(a[0], a[1], a[2], s.r, s.g, s.b, f1, b[0], b[1], b[2], s.r, s.g, s.b, f2);
      }
    }

    gl.bindBuffer(gl.ARRAY_BUFFER, lineBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, lineData.subarray(0, lPtr));
    gl.bindBuffer(gl.ARRAY_BUFFER, ptBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, ptData.subarray(0, pPtr));

    return { lineVerts: lPtr / 7, ptVerts: pPtr / 8 };
  }

  function renderFrame(W, H, t, dt, dprVal) {
    if (canvas.width !== W || canvas.height !== H) {
      canvas.width = W;
      canvas.height = H;
    }
    gl.viewport(0, 0, W, H);

    const aspect = W / Math.max(H, 1);
    const baseDist = aspect < 1 ? 13.6 / Math.max(aspect, 0.48) : 15.6;
    const camAngle = Math.sin(t * 0.35) * 0.14;
    const camDist = baseDist + Math.sin(t * 0.45) * 0.8;
    const camY = 2.6 + Math.sin(t * 0.3) * 0.25;
    const eye = [Math.sin(camAngle) * camDist, camY, Math.cos(camAngle) * camDist];
    const target = [0, 3.6, 0];

    const proj = perspective(48 * Math.PI / 180, aspect, 0.2, 200);
    const view = lookAt(eye, target);
    const vp = mulMat4(proj, view);

    const horizonY = projectY(vp, -Math.sin(camAngle) * 140, 0, -Math.cos(camAngle) * 140);
    const { lineVerts, ptVerts } = updateFireworks(dt, t, prevT);
    prevT = t;

    gl.disable(gl.BLEND);
    gl.useProgram(bgProg);
    gl.uniform1f(bgLoc.time, t);
    gl.uniform1f(bgLoc.horizon, horizonY);
    gl.uniform1f(bgLoc.flash, skyFlash);
    gl.uniform2f(bgLoc.res, W, H);
    gl.bindVertexArray(bgVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);

    if (lineVerts > 0) {
      gl.useProgram(lineProg);
      gl.uniformMatrix4fv(lineLoc.vp, false, vp);
      gl.uniform1f(lineLoc.time, t);
      gl.bindVertexArray(lineVao);
      gl.uniform1f(lineLoc.reflect, 1.0);
      gl.drawArrays(gl.LINES, 0, lineVerts);
      gl.uniform1f(lineLoc.reflect, 0.0);
      gl.drawArrays(gl.LINES, 0, lineVerts);
    }

    if (ptVerts > 0) {
      gl.useProgram(ptProg);
      gl.uniformMatrix4fv(ptLoc.vp, false, vp);
      gl.uniform1f(ptLoc.time, t);
      gl.uniform1f(ptLoc.dpr, dprVal);
      gl.bindVertexArray(ptVao);
      gl.uniform1f(ptLoc.reflect, 1.0);
      gl.drawArrays(gl.POINTS, 0, ptVerts);
      gl.uniform1f(ptLoc.reflect, 0.0);
      gl.drawArrays(gl.POINTS, 0, ptVerts);
    }

    gl.useProgram(textProg);
    gl.uniformMatrix4fv(textLoc.vp, false, vp);
    gl.uniform1f(textLoc.time, t);
    gl.uniform1f(textLoc.dpr, dprVal);
    gl.bindVertexArray(textVao);
    gl.uniform1f(textLoc.reflect, 1.0);
    gl.drawArrays(gl.POINTS, 0, TEXT_COUNT);
    gl.uniform1f(textLoc.reflect, 0.0);
    gl.drawArrays(gl.POINTS, 0, TEXT_COUNT);
  }

  const CODE_SNIPPET = `const LOOP_SEC = 12.0;
const TEXT_COUNT = 10500;

function launchFirework(tx, ty, tz, palIdx, style, scale = 1.0) {
  const pal = PALETTES[palIdx % PALETTES.length];
  rockets.push({
    x: tx * 0.7, y: 0.1, z: tz,
    tx, ty, tz, age: 0, dur: 0.62,
    pal, style, scale, trail: []
  });
}

function explode(r) {
  const isWillow = r.style === 0;
  const count = Math.floor((isWillow ? 150 : 130) * r.scale);
  skyFlash = Math.min(1.0, skyFlash + 0.42 * r.scale);

  for (let i = 0; i < count; i++) {
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(2 * Math.random() - 1);
    const spd = (5.2 + Math.random() * 3.6) * r.scale;
    sparks.push({
      x: r.tx, y: r.ty, z: r.tz,
      vx: Math.sin(phi) * Math.cos(theta) * spd,
      vy: Math.sin(phi) * Math.sin(theta) * spd,
      vz: Math.cos(phi) * spd,
      grav: isWillow ? 2.4 : 1.8,
      life: isWillow ? 2.2 : 1.5,
      trail: []
    });
  }
}

function spawnTextRain() {
  for (let i = 0; i < 240; i++) {
    const idx = Math.floor(Math.random() * TEXT_COUNT) * 3;
    sparks.push({
      x: finalPts[idx], y: finalPts[idx + 1], z: finalPts[idx + 2],
      vx: (Math.random() - 0.5) * 0.35,
      vy: -0.8 - Math.random() * 1.4,
      vz: 0, grav: 3.8, life: 2.1, trail: []
    });
  }
}`;

  function showCode() {
    const raw = CODE_SNIPPET.replace(/&/g, '&amp;').replace(/</g, '&lt;');
    $('code').innerHTML = raw.replace(
      /\b(const|let|for|if|else|return|function)\b|\b(\d*\.?\d+)\b/g,
      (m, kw) => (kw ? `<b>${m}</b>` : `<i>${m}</i>`)
    );
  }

  function toast(msg) {
    $('toast').textContent = msg;
    $('toast').classList.add('on');
    clearTimeout($('toast')._t);
    $('toast')._t = setTimeout(() => $('toast').classList.remove('on'), 2200);
  }

  function buildShareUrl() {
    const p = new URLSearchParams({ code: state.code ? '1' : '0' });
    if (state.to.trim()) p.set('to', state.to.trim());
    return location.href.split('?')[0] + '?' + p;
  }

  function refreshUI() {
    body.classList.toggle('code', state.code);
    $('codeBtn').className = state.code ? 'on' : '';
  }

  let T = 0, prevT = 0, lastNow = performance.now(), scrubbing = false, saving = false;

  function resetShow() {
    rockets.length = 0;
    sparks.length = 0;
    nextCue = 0;
    rainSpawned = false;
    skyFlash = 0;
    T = 0;
    prevT = 0;
  }

  canvas.addEventListener('pointerdown', (e) => {
    if (body.classList.contains('hidden')) {
      body.classList.add('peek');
      setTimeout(() => body.classList.remove('peek'), 2500);
    }
    const r = canvas.getBoundingClientRect();
    const nx = ((e.clientX - r.left) / r.width) * 2 - 1;
    const ny = 1 - ((e.clientY - r.top) / r.height);
    const tx = nx * (r.width < r.height ? 5.6 : 9.0);
    const ty = Math.max(2.6, ny * 10.2);
    launchFirework(tx, ty, -2.0, Math.floor(Math.random() * PALETTES.length), null, 1.3);
  });

  let typingTimer;
  $('name').value = state.to;
  $('name').oninput = (e) => {
    state.to = e.target.value = cleanName(e.target.value);
    clearTimeout(typingTimer);
    typingTimer = setTimeout(() => {
      buildText(state.to);
    }, 150);
  };

  $('replayBtn').onclick = resetShow;
  $('codeBtn').onclick = () => { state.code = !state.code; refreshUI(); };
  $('hide').onclick = () => body.classList.add('hidden');
  $('pill').onclick = () => body.classList.remove('recipient', 'hidden', 'peek');
  if (state.to) body.classList.add('recipient');

  $('share').onclick = async () => {
    const link = buildShareUrl();
    let copied = true;
    try { await navigator.clipboard.writeText(link); } catch { copied = false; }
    if (navigator.share) { try { await navigator.share({ url: link }); } catch {} }
    if (copied) toast('Link Copied!');
    else if (!navigator.share) prompt('Copy this link', link);
  };

  const scrubBar = $('scrub');
  const setScrub = (e) => {
    const r = scrubBar.getBoundingClientRect();
    const nt = Math.min(LOOP_SEC - 0.01, Math.max(0, ((e.clientX - r.left) / r.width) * LOOP_SEC));
    if (nt < T) resetShow();
    T = nt;
  };
  scrubBar.onpointerdown = (e) => { scrubBar.setPointerCapture(e.pointerId); scrubbing = true; setScrub(e); };
  scrubBar.onpointermove = (e) => { if (scrubbing) setScrub(e); };
  scrubBar.onpointerup = scrubBar.onpointercancel = () => { scrubbing = false; };

  function updateProgress() {
    $('fill').style.width = (T / LOOP_SEC) * 100 + '%';
    if (state.code) {
      const c = $('code');
      c.scrollTop = (T / LOOP_SEC) * (c.scrollHeight - c.clientHeight);
    }
  }

  function loop(now) {
    const dt = Math.min(0.05, Math.max(0, (now - lastNow) / 1000));
    lastNow = now;
    if (!saving) {
      if (!scrubbing) T = (T + dt) % LOOP_SEC;
      const dpr = Math.min(devicePixelRatio || 1, 1.5);
      const W = Math.max(1, (canvas.clientWidth * dpr) | 0);
      const H = Math.max(1, (canvas.clientHeight * dpr) | 0);
      renderFrame(W, H, T, dt, dpr);
      updateProgress();
    }
    requestAnimationFrame(loop);
  }

  function parseCodeLines(ctx) {
    ctx.font = '18px monospace';
    return CODE_SNIPPET.split('\n')
      .flatMap((line) => line.match(/.{1,62}/g) || [''])
      .map((line) => {
        let left = 18;
        return line.split(/(\b(?:const|let|for|if|else|return|function)\b|\b\d*\.?\d+\b)/).map((text) => {
          const part = {
            text,
            left,
            color: /^(const|let|for|if|else|return|function)$/.test(text)
              ? '#fbbf24'
              : /^\d*\.?\d+$/.test(text)
                ? '#7dd3fc'
                : '#c8ccd8'
          };
          left += ctx.measureText(text).width;
          return part;
        });
      });
  }

  function composeExportFrame(ctx, H, lines) {
    ctx.fillStyle = '#03040a';
    ctx.fillRect(0, 0, 1080, 1920);
    ctx.drawImage(canvas, 0, 0, 1080, H);
    ctx.save();
    ctx.scale(1.5, 1.5);
    ctx.font = 'italic 700 30px system-ui, sans-serif';
    ctx.letterSpacing = '4px';
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(255,255,255,.32)';
    ctx.fillText('NSX', 696, H / 1.5 - 24);
    ctx.letterSpacing = '0px';
    if (!lines) return ctx.restore();

    ctx.fillStyle = '#07080f';
    ctx.fillRect(0, 832, 720, 448);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 834, 720, 446);
    ctx.clip();
    ctx.font = '18px monospace';
    ctx.textAlign = 'left';
    const top = 862 - (T / LOOP_SEC) * Math.max(0, lines.length * 28 - 420);
    for (let i = Math.max(0, ((820 - top) / 28) | 0); i < lines.length && top + i * 28 < 1300; i++) {
      for (const part of lines[i]) {
        ctx.fillStyle = part.color;
        ctx.fillText(part.text, part.left, top + i * 28);
      }
    }
    ctx.restore();
    ctx.fillStyle = '#2b2416';
    ctx.fillRect(0, 832, 720, 2);
    ctx.restore();
  }

  function downloadBlob(blob, ext) {
    const name = state.to.trim().replace(/\s+/g, '-');
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = 'New-year-27' + (name ? '-' + name : '') + ext;
    body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 60000);
  }

  function muxMP4(samples, description) {
    const join = (parts) => {
      const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
      let o = 0;
      for (const p of parts) { out.set(p, o); o += p.length; }
      return out;
    };
    const u32 = (...v) => { const d = new DataView(new ArrayBuffer(v.length * 4)); v.forEach((n, i) => d.setUint32(i * 4, n >>> 0)); return new Uint8Array(d.buffer); };
    const u16 = (...v) => new Uint8Array(v.flatMap((n) => [(n >> 8) & 255, n & 255]));
    const str = (t) => new TextEncoder().encode(t);
    const box = (type, ...parts) => { const data = join(parts); return join([u32(data.length + 8), str(type), data]); };
    const full = (type, flags, ...parts) => box(type, u32(flags), ...parts);

    const count = samples.length, length = count * 1000;
    const matrix = u32(65536, 0, 0, 0, 65536, 0, 0, 0, 1073741824);
    const keys = samples.flatMap((s, i) => (s.key ? [i + 1] : []));
    const shifts = samples.flatMap((s, i) => [1, Math.round(s.time * 0.03) - i * 1000]);
    const ftyp = box('ftyp', str('isom'), u32(512), str('isomiso2avc1mp41'));
    const avc1 = box('avc1', u16(0, 0, 0, 1), new Uint8Array(16), u16(1080, 1920), u32(0x480000, 0x480000, 0), u16(1), new Uint8Array(32), u16(24, 65535), box('avcC', description));
    const moov = (offset) => box('moov',
      full('mvhd', 0, u32(0, 0, 30000, length, 65536), u16(256, 0), u32(0, 0), matrix, u32(0, 0, 0, 0, 0, 0, 2)),
      box('trak',
        full('tkhd', 7, u32(0, 0, 1, 0, length, 0, 0), u16(0, 0, 0, 0), matrix, u32(1080 * 65536, 1920 * 65536)),
        box('mdia',
          full('mdhd', 0, u32(0, 0, 30000, length), u16(0x55c4, 0)),
          full('hdlr', 0, u32(0), str('vide'), u32(0, 0, 0), str('Video\0')),
          box('minf',
            full('vmhd', 1, u32(0, 0)),
            box('dinf', full('dref', 0, u32(1), full('url ', 1))),
            box('stbl',
              full('stsd', 0, u32(1), avc1),
              full('stts', 0, u32(1, count, 1000)),
              full('ctts', 0x01000000, u32(count, ...shifts)),
              full('stss', 0, u32(keys.length, ...keys)),
              full('stsc', 0, u32(1, 1, count, 1)),
              full('stsz', 0, u32(0, count, ...samples.map((s) => s.data.length))),
              full('stco', 0, u32(1, offset)))))));
    const head = moov(ftyp.length + moov(0).length + 8);
    const total = samples.reduce((n, s) => n + s.data.length, 8);
    return new Blob([ftyp, head, u32(total), str('mdat'), ...samples.map((s) => s.data)], { type: 'video/mp4' });
  }

  async function exportVideo() {
    const button = $('save');
    const base = { width: 1080, height: 1920, framerate: 30, bitrate: 16_000_000, latencyMode: 'quality', avc: { format: 'avc' } };
    button.disabled = true;
    let config;
    search: for (const extra of [{ bitrateMode: 'constant' }, {}]) {
      for (const codec of ['avc1.64002a', 'avc1.4d002a', 'avc1.42002a']) {
        const candidate = { ...base, ...extra, codec };
        try { if ((await VideoEncoder.isConfigSupported(candidate)).supported) { config = candidate; break search; } } catch {}
      }
    }
    if (!config) { button.disabled = false; return recordLive(); }

    const out = document.createElement('canvas');
    out.width = 1080;
    out.height = 1920;
    const ctx = out.getContext('2d');
    const showCodePanel = state.code;
    const H = showCodePanel ? 1248 : 1920;
    const lines = showCodePanel && parseCodeLines(ctx);
    const samples = [];
    let encoder, description, failure;

    saving = true;
    body.classList.add('saving');
    resetShow();

    try {
      encoder = new VideoEncoder({
        output: (chunk, meta) => {
          if (meta?.decoderConfig?.description) {
            const d = meta.decoderConfig.description;
            description = new Uint8Array(ArrayBuffer.isView(d) ? d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength) : d.slice(0));
          }
          const data = new Uint8Array(chunk.byteLength);
          chunk.copyTo(data);
          samples.push({ data, key: chunk.type === 'key', time: chunk.timestamp });
        },
        error: (e) => { failure = e; }
      });
      encoder.configure(config);
      for (let i = 0; i < TOTAL_FRAMES; i++) {
        if (failure) throw failure;
        T = i / 30;
        renderFrame(1080, H, T, 1 / 30, 1.5);
        composeExportFrame(ctx, H, lines);
        const frame = new VideoFrame(out, { timestamp: Math.round((i * 1e6) / 30), duration: Math.round(1e6 / 30) });
        encoder.encode(frame, { keyFrame: i % 15 === 0 });
        frame.close();
        button.textContent = ((i / (TOTAL_FRAMES / 100)) | 0) + '%';
        updateProgress();
        do { await new Promise((r) => setTimeout(r, 0)); } while (encoder.encodeQueueSize > 4 && !failure);
      }
      await encoder.flush();
      if (failure || samples.length !== TOTAL_FRAMES || !description) throw failure || new Error('Incomplete video');
      const file = muxMP4(samples, description);
      downloadBlob(file, '.mp4');
      toast(`Saved ${(file.size / 1048576).toFixed(1)} MB`);
      button.textContent = '100%';
    } catch (err) {
      console.error(err);
      toast('Could not save the video');
    }

    if (encoder && encoder.state !== 'closed') encoder.close();
    resetShow();
    saving = false;
    lastNow = performance.now();
    body.classList.remove('saving');
    button.textContent = 'Save';
    button.disabled = false;
  }

  function recordLive() {
    if (saving) return;
    const type = window.MediaRecorder && [
      'video/mp4;codecs=avc1.42E01E', 'video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'
    ].find((m) => MediaRecorder.isTypeSupported(m));
    const out = document.createElement('canvas');
    out.width = 1080;
    out.height = 1920;
    if (!type || !out.captureStream) return toast('This browser cannot save video');

    const ctx = out.getContext('2d');
    const stream = out.captureStream(30);
    const track = stream.getVideoTracks()[0];
    const chunks = [];
    const showCodePanel = state.code;
    const H = showCodePanel ? 1248 : 1920;
    const lines = showCodePanel && parseCodeLines(ctx);
    let recorder, cancelled = false, start;

    const onHide = () => { if (document.hidden) cancelled = true; };
    const cleanup = () => {
      resetShow();
      saving = false;
      lastNow = performance.now();
      document.removeEventListener('visibilitychange', onHide);
      stream.getTracks().forEach((t) => t.stop());
      body.classList.remove('saving');
      $('save').textContent = 'Save';
      $('save').disabled = false;
    };

    const paint = (i) => {
      T = i / 30;
      renderFrame(1080, H, T, 1 / 30, 1.5);
      composeExportFrame(ctx, H, lines);
      updateProgress();
      track.requestFrame?.();
    };

    const tick = () => {
      if (cancelled) return recorder.stop();
      const i = ((performance.now() - start) * 0.03) | 0;
      if (i >= TOTAL_FRAMES) return recorder.stop();
      paint(i);
      $('save').textContent = ((i / (TOTAL_FRAMES / 100)) | 0) + '%';
      setTimeout(tick, Math.max(0, start + (i + 1) / 0.03 - performance.now()));
    };

    try {
      recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 16_000_000 });
      saving = true;
      body.classList.add('saving');
      $('save').disabled = true;
      resetShow();
      document.addEventListener('visibilitychange', onHide);
      recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
      recorder.onstop = () => {
        cleanup();
        if (cancelled) return toast('Saving stopped.');
        downloadBlob(new Blob(chunks, { type }), type.includes('mp4') ? '.mp4' : '.webm');
      };
      paint(0);
      recorder.start(250);
      start = performance.now();
      tick();
    } catch {
      cleanup();
      toast('Could not start recording');
    }
  }

  $('save').onclick = () => (window.VideoEncoder ? exportVideo() : recordLive());

  refreshUI();
  showCode();
  requestAnimationFrame(loop);
})();
