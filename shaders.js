window.SHADERS = {
  bgVert: `#version 300 es
precision highp float;
out vec2 v_uv;
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  v_uv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.999, 1.0);
}
`,

  bgFrag: `#version 300 es
precision highp float;
in vec2 v_uv;
uniform float u_time;
uniform float u_horizon;
uniform float u_flash;
uniform vec2 u_res;
out vec4 outColor;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

float skyline(float x) {
  float edge = 0.55 + 0.85 * pow(abs(x - 0.5) * 2.0, 1.25);
  float c1 = floor(x * 34.0);
  float c2 = floor(x * 68.0);
  float b1 = step(0.14, hash(vec2(c1, 1.0))) * (0.016 + hash(vec2(c1, 2.0)) * 0.048) * edge;
  float b2 = step(0.28, hash(vec2(c2, 3.0))) * (0.010 + hash(vec2(c2, 4.0)) * 0.028) * edge;
  return max(b1, b2);
}

void main() {
  vec2 uv = v_uv;
  float h = u_horizon;
  vec3 col;

  if (uv.y >= h) {
    float sy = clamp((uv.y - h) / max(1.0 - h, 0.001), 0.0, 1.0);
    vec3 zen = vec3(0.006, 0.009, 0.024);
    vec3 hor = vec3(0.028, 0.042, 0.095);
    col = mix(hor, zen, pow(sy, 0.65));

    float burstGlow = u_flash * exp(-length((uv - vec2(0.5, h + 0.34)) * vec2(1.3, 1.8)) * 2.2);
    col += vec3(0.72, 0.50, 0.22) * burstGlow;

    vec2 sg = floor(uv * vec2(u_res.x * 0.32, u_res.y * 0.32));
    float st = hash(sg);
    if (st > 0.9968) {
      float tw = 0.55 + 0.45 * sin(u_time * 3.0 + st * 140.0);
      col += vec3(0.88, 0.92, 1.0) * tw * smoothstep(0.05, 0.35, sy);
    }

    float cityH = skyline(uv.x);
    if (uv.y - h < cityH) {
      col = vec3(0.008, 0.010, 0.020);
      vec2 cell = vec2(uv.x * 230.0, (uv.y - h) * 330.0);
      vec2 win = fract(cell);
      float lit = hash(floor(cell));
      if (lit > 0.89 && win.x > 0.28 && win.x < 0.72 && win.y > 0.28 && win.y < 0.72) {
        col += vec3(0.98, 0.78, 0.42) * 0.34;
      }
    }
  } else {
    float wy = clamp((h - uv.y) / max(h, 0.001), 0.0, 1.0);
    col = mix(vec3(0.016, 0.024, 0.058), vec3(0.004, 0.006, 0.014), pow(wy, 0.58));
    float rip = sin(wy * 110.0 - u_time * 3.0 + sin(uv.x * 24.0 + u_time)) * 0.5 + 0.5;
    float sheen = exp(-pow((uv.x - 0.5) * 2.2, 2.0)) * (1.0 - wy) * rip * (0.04 + u_flash * 0.18);
    col += mix(vec3(0.32, 0.48, 0.78), vec3(0.98, 0.76, 0.36), u_flash) * sheen;
    col += vec3(0.18, 0.22, 0.36) * exp(-wy * 42.0) * 0.4;
  }

  outColor = vec4(col, 1.0);
}
`,

  lineVert: `#version 300 es
precision highp float;

layout(location = 0) in vec3 a_pos;
layout(location = 1) in vec4 a_col;

uniform mat4 u_vp;
uniform float u_time;
uniform float u_reflect;

out vec4 v_col;

void main() {
  vec3 pos = a_pos;
  vec4 col = a_col;

  if (u_reflect > 0.5) {
    pos.y = -abs(pos.y) * 0.44;
    pos.x += sin(pos.y * 7.0 + u_time * 4.5) * 0.05;
    col.a *= 0.32 * clamp(1.0 + pos.y * 0.09, 0.2, 1.0);
  }

  gl_Position = u_vp * vec4(pos, 1.0);
  v_col = col;
}
`,

  lineFrag: `#version 300 es
precision highp float;
in vec4 v_col;
out vec4 outColor;

void main() {
  if (v_col.a <= 0.01) discard;
  outColor = v_col;
}
`,

  ptVert: `#version 300 es
precision highp float;

layout(location = 0) in vec3 a_pos;
layout(location = 1) in vec4 a_col;
layout(location = 2) in float a_size;

uniform mat4 u_vp;
uniform float u_time;
uniform float u_dpr;
uniform float u_reflect;

out vec4 v_col;

void main() {
  vec3 pos = a_pos;
  vec4 col = a_col;
  float sz = a_size;

  if (u_reflect > 0.5) {
    if (pos.y <= 0.05) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      gl_PointSize = 0.0;
      v_col = vec4(0.0);
      return;
    }
    pos.y = -pos.y * 0.44;
    pos.x += sin(pos.y * 7.0 + u_time * 4.5) * 0.05;
    col.a *= 0.34 * clamp(1.0 + pos.y * 0.09, 0.2, 1.0);
    sz *= 1.25;
  }

  vec4 clip = u_vp * vec4(pos, 1.0);
  gl_Position = clip;
  gl_PointSize = clamp((sz * 34.0 * u_dpr) / max(clip.w, 1.0), 1.2, 32.0 * u_dpr);
  v_col = col;
}
`,

  ptFrag: `#version 300 es
precision highp float;
in vec4 v_col;
out vec4 outColor;

void main() {
  if (v_col.a <= 0.01) discard;
  vec2 uv = gl_PointCoord - 0.5;
  float d = dot(uv, uv);
  if (d > 0.25) discard;
  float halo = exp(-d * 14.0);
  float core = exp(-d * 48.0);
  vec3 c = v_col.rgb * halo + vec3(1.0) * core * 0.72;
  outColor = vec4(c, (halo * 0.88 + core * 0.5) * v_col.a);
}
`,

  textVert: `#version 300 es
precision highp float;

layout(location = 0) in vec3 a_n3;
layout(location = 1) in vec3 a_n2;
layout(location = 2) in vec3 a_n1;
layout(location = 3) in vec3 a_final;
layout(location = 4) in vec4 a_rand;

uniform mat4 u_vp;
uniform float u_time;
uniform float u_dpr;
uniform float u_reflect;

out vec3 v_col;
out float v_alpha;

float easeOutCubic(float x) {
  return 1.0 - pow(1.0 - clamp(x, 0.0, 1.0), 3.0);
}

void main() {
  float t = mod(u_time, 12.0);
  vec3 pos = vec3(0.0);
  vec3 col = vec3(1.0, 0.86, 0.42);
  float alpha = 0.0;
  float sz = 1.55 + a_rand.z * 1.0;

  if (t < 3.0) {
    float sec = floor(t);
    float lt = fract(t);
    vec3 base = sec < 0.5 ? a_n3 : (sec < 1.5 ? a_n2 : a_n1);
    float pop = easeOutCubic(lt / 0.22);
    float scatter = smoothstep(0.74, 1.0, lt);
    vec3 drift = vec3(
      sin(a_rand.x * 40.0),
      cos(a_rand.y * 40.0) - 0.5,
      sin(a_rand.z * 25.0)
    ) * scatter * 1.1;
    pos = base * mix(0.85, 1.0, pop) + drift;
    alpha = smoothstep(0.0, 0.16, lt) * (1.0 - scatter);
    col = mix(vec3(1.0, 0.72, 0.22), vec3(1.0, 0.96, 0.74), a_rand.y);
    sz = 1.7 + a_rand.z * 1.1;
  } else if (t >= 4.1 && t < 9.2) {
    float dt = t - 4.1 - a_rand.x * 0.22;
    float m = easeOutCubic(dt / 0.85);
    vec3 origin = vec3(0.0, 5.2, -0.5);
    vec3 dir = normalize(a_final - origin + vec3(
      sin(a_rand.x * 31.4),
      cos(a_rand.y * 47.1),
      sin(a_rand.z * 19.7)
    ) * 0.35);
    vec3 burstPos = origin + dir * (1.1 + a_rand.z * 2.0) * (1.0 - m);
    pos = mix(burstPos, a_final, m);
    pos.y += sin(t * 2.6 + a_final.x * 0.55 + a_rand.x * 6.28) * 0.03 * m;

    alpha = smoothstep(0.0, 0.25, dt);
    float wave = sin(a_final.x * 0.55 - t * 3.0) * 0.5 + 0.5;
    vec3 topCol = mix(vec3(1.0, 0.94, 0.74), vec3(1.0, 0.80, 0.30), wave);
    vec3 midCol = mix(vec3(1.0, 0.78, 0.24), vec3(1.0, 0.97, 0.82), wave);
    vec3 botCol = mix(vec3(0.45, 0.92, 1.0), vec3(1.0, 0.56, 0.82), wave);
    col = a_final.y > 6.4 ? topCol : (a_final.y > 3.9 ? midCol : botCol);
    col = mix(vec3(1.0, 0.98, 0.85), col, m);
  } else if (t >= 9.2) {
    float ft = max(0.0, t - 9.2 - a_rand.x * 0.32);
    float grav = 2.9 + a_rand.z * 2.2;
    pos = a_final;
    pos.x += (a_rand.y - 0.5) * 0.45 * ft;
    pos.y -= 0.5 * grav * ft * ft;
    pos.z += (a_rand.z - 0.5) * 0.35 * ft;

    float groundFade = smoothstep(0.0, 0.65, pos.y);
    alpha = (1.0 - smoothstep(1.9, 2.75, ft)) * groundFade;
    col = mix(vec3(1.0, 0.92, 0.65), vec3(1.0, 0.62, 0.18), clamp(ft * 0.65, 0.0, 1.0));
    sz = 1.65 + a_rand.z * 1.1;
  }

  float tw = 0.82 + 0.18 * sin(t * 11.0 + a_rand.x * 45.0);
  alpha *= tw;

  if (u_reflect > 0.5) {
    if (pos.y <= 0.05) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      gl_PointSize = 0.0;
      v_col = vec3(0.0);
      v_alpha = 0.0;
      return;
    }
    pos.y = -pos.y * 0.44;
    pos.x += sin(pos.y * 7.0 + u_time * 4.5) * 0.06;
    alpha *= 0.34 * clamp(1.0 + pos.y * 0.09, 0.2, 1.0);
    sz *= 1.3;
  }

  vec4 clip = u_vp * vec4(pos, 1.0);
  gl_Position = clip;
  gl_PointSize = clamp((sz * 22.0 * u_dpr) / max(clip.w, 1.0), 1.1, 9.0 * u_dpr);
  v_col = col;
  v_alpha = alpha;
}
`,

  textFrag: `#version 300 es
precision highp float;
in vec3 v_col;
in float v_alpha;
out vec4 outColor;

void main() {
  if (v_alpha <= 0.01) discard;
  vec2 uv = gl_PointCoord - 0.5;
  float d = dot(uv, uv);
  if (d > 0.25) discard;
  float core = exp(-d * 38.0);
  float halo = exp(-d * 13.0);
  vec3 c = v_col * halo + vec3(1.0) * core * 0.6;
  outColor = vec4(c, (halo * 0.88 + core * 0.45) * v_alpha);
}
`
};
