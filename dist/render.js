import { getStadium } from './stadiums.js';
import { BOBOV_CEILING, cameraSubjects, canvasSightlines, cutBobovRoof, sceneryCutawayShader } from './stadium-camera.js';
import { BOBOV_BULB, bobovCrowdVertex, bobovFan, bobovFanMesh, crowdMotion, crowdResponse } from './bobov-crowd.js';

// The simulation uses yards, with +Z pointing toward the offense's far end zone.
const WIDTH = 26.667;
const WHITE = [0.88, 0.94, 0.83];
const DARK = [0.035, 0.065, 0.085];
const LIME = [0.80, 1.00, 0.26];
const BLUE = [0.19, 0.69, 1.00];
const GOLD = [1.00, 0.80, 0.23];
const AVATAR_BLUE = [0.39, 0.91, 1.00];
const BOBOV = 'bobov';
const COAT = [.118, .123, .151];
const FUR = [.31, .183, .105];
const AWAY_BEKISHE = [.89, .72, .42];
const BEKISHE_STRIPE = [.43, .28, .115];
const STRIPED_SILK = 7;
const TAU = Math.PI * 2;
const clamp = (v, low, high) => Math.max(low, Math.min(high, v));
const mix = (a, b, t) => a + (b - a) * t;
const add = (a, b) => a.map((v, i) => v + b[i]);
const sub = (a, b) => a.map((v, i) => v - b[i]);
const scale = (a, s) => a.map(v => v * s);
const length = a => Math.hypot(...a);
const unit = a => scale(a, 1 / (length(a) || 1));
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const tint = (a, b, t) => a.map((v, i) => mix(v, b[i], t));

function color(value, fallback) {
  if (typeof value !== 'string' || !/^#(?:[a-f\d]{3}|[a-f\d]{6})$/i.test(value)) return fallback;
  const hex = value.length === 4 ? value.slice(1).split('').map(c => c + c).join('') : value.slice(1);
  return [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
}

function viewing(eye, center, aspect, angle) {
  const front = unit(sub(center, eye));
  const right = unit(cross([0, 1, 0], front));
  const up = cross(front, right);
  const f = 1 / Math.tan(angle / 2);
  const sx = f / aspect;
  const near = 0.25;
  const far = 360;
  const a = (far + near) / (far - near);
  const b = -2 * near * far / (far - near);
  const x = scale(right, sx);
  const y = scale(up, f);
  const z = scale(front, a);
  return {
    eye, front, right, up, f, sx,
    matrix: new Float32Array([
      x[0], y[0], z[0], front[0],
      x[1], y[1], z[1], front[1],
      x[2], y[2], z[2], front[2],
      -dot(x, eye), -dot(y, eye), -dot(z, eye) + b, -dot(front, eye),
    ]),
  };
}

function cube() {
  const data = [];
  for (let axis = 0; axis < 3; axis++) {
    for (const sign of [-1, 1]) {
      const normal = [0, 0, 0];
      normal[axis] = sign;
      const face = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => {
        const p = [0, 0, 0];
        p[axis] = sign;
        p[(axis + 1) % 3] = a;
        p[(axis + 2) % 3] = b;
        return p;
      });
      for (const idx of [0, 1, 2, 0, 2, 3]) data.push(...face[idx], ...normal);
    }
  }
  return data;
}

function ellipsoid(rows = 6, sides = 10) {
  const data = [];
  const point = (i, j) => {
    const theta = Math.PI * i / rows;
    const phi = TAU * j / sides;
    return [Math.sin(theta) * Math.cos(phi), Math.cos(theta), Math.sin(theta) * Math.sin(phi)];
  };
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < sides; j++) {
      const a = point(i, j);
      const b = point(i + 1, j);
      const c = point(i + 1, j + 1);
      const d = point(i, j + 1);
      for (const p of [a, b, c, a, c, d]) data.push(...p, ...p);
    }
  }
  return data;
}

function cylinder(sides) {
  const data = [];
  const ring = (angle, y) => [Math.cos(angle), y, Math.sin(angle)];
  for (let i = 0; i < sides; i++) {
    const a = TAU * i / sides;
    const b = TAU * (i + 1) / sides;
    const lowA = ring(a, -1), highA = ring(a, 1), lowB = ring(b, -1), highB = ring(b, 1);
    for (const [point, angle] of [[lowA,a], [highA,a], [lowB,b], [lowB,b], [highA,a], [highB,b]]) {
      data.push(...point, ...ring(angle, 0));
    }
    for (const point of [[0,1,0], highB, highA]) data.push(...point, 0, 1, 0);
  }
  return data;
}

function annulus() {
  const data = [];
  for (let i = 0; i < 48; i++) {
    const a = TAU * i / 48;
    const b = TAU * (i + 1) / 48;
    const at = (t, r) => [r * Math.cos(t), 0, r * Math.sin(t)];
    for (const p of [at(a, 1), at(a, .89), at(b, 1), at(b, 1), at(a, .89), at(b, .89)]) {
      data.push(...p, 0, 1, 0);
    }
  }
  return data;
}

const QUAD = [
  -1, 0, -1, 0, 1, 0, 1, 0, -1, 0, 1, 0, 1, 0, 1, 0, 1, 0,
  -1, 0, -1, 0, 1, 0, 1, 0, 1, 0, 1, 0, -1, 0, 1, 0, 1, 0,
];

const STATIC_VERT = `
  attribute vec3 aPosition, aNormal, aColor;
  attribute float aMaterial;
  uniform mat4 uView;
  varying vec3 vWorld, vNormal, vColor;
  varying float vMaterial;
  void main() {
    vWorld = aPosition;
    vNormal = aNormal;
    vColor = aColor;
    vMaterial = aMaterial;
    gl_Position = uView * vec4(vWorld, 1.0);
  }
`;
const MODEL_VERT = `
  attribute vec3 aPosition, aNormal;
  attribute vec4 aRowX, aRowY, aRowZ, aColor;
  varying float vCoatX;
  uniform mat4 uView;
  varying vec3 vWorld, vNormal, vColor;
  varying float vMaterial;
  void main() {
    vec4 p = vec4(aPosition, 1.0);
    vWorld = vec3(dot(aRowX, p), dot(aRowY, p), dot(aRowZ, p));
    mat3 columns = mat3(
      normalize(vec3(aRowX.x, aRowY.x, aRowZ.x)),
      normalize(vec3(aRowX.y, aRowY.y, aRowZ.y)),
      normalize(vec3(aRowX.z, aRowY.z, aRowZ.z))
    );
    vNormal = columns * aNormal;
    vColor = aColor.rgb;
    vMaterial = aColor.a;
    vCoatX = aPosition.x;
    gl_Position = uView * vec4(vWorld, 1.0);
  }
`;
const FRAG = (scenery = false, playerModel = false) => `
  precision highp float;
  uniform vec3 uEye;
  uniform float uWarmth;
  uniform float uWeather;
  uniform float uTime;
  varying vec3 vWorld, vNormal, vColor;
  varying float vMaterial;
  ${scenery ? sceneryCutawayShader : ''}
  ${playerModel ? 'varying float vCoatX;' : ''}
  void main() {
    float material = mod(vMaterial, 10.0);
    ${scenery ? `if (vMaterial >= 10.0) {
      if (vMaterial >= 20.0 && uRoofCut > 0.5) discard;
      if (coversPlay(vWorld)) discard;
    }` : ''}
    vec3 n = normalize(vNormal + vec3(0.0, 0.0001, 0.0));
    vec3 viewDir = normalize(uEye - vWorld);
    vec3 lightKey = normalize(vec3(-0.52, 0.92, -0.35));
    vec3 lightFill = normalize(vec3(0.62, 0.78, 0.42));
    float diffKey = max(dot(n, lightKey), 0.0);
    float diffFill = max(dot(n, lightFill), 0.0);
    float hemi = n.y * 0.5 + 0.5;
    vec3 ambient = mix(vec3(0.28, 0.34, 0.30), vec3(0.42, 0.48, 0.56), hemi);
    vec3 lighting = ambient + vec3(0.64, 0.65, 0.68) * diffKey + vec3(0.24, 0.28, 0.34) * diffFill;
    float shade = 0.52 + 0.48 * diffKey + 0.14 * diffFill;
    vec3 c = vColor * lighting;
    float distanceToEye = length(vWorld - uEye);
    if (material > 0.5 && material < 1.5) {
      vec2 tile = floor(vWorld.xz * 56.0);
      float fine = fract(sin(dot(tile, vec2(12.9898, 78.233))) * 43758.5453);
      vec2 microTile = floor(vWorld.xz * 18.0);
      float tuft = fract(sin(dot(microTile, vec2(39.346, 11.135))) * 24634.6345);
      float broad = 0.55 + 0.45 * sin(vWorld.x * 3.7 + sin(vWorld.z * 2.9)) * sin(vWorld.z * 3.8);
      float visibleGrain = 1.0 - smoothstep(12.0, 62.0, distanceToEye);
      float hashWear = 1.0 - smoothstep(2.5, 9.5, abs(vWorld.x));
      float fieldGlow = 1.0 - smoothstep(14.0, 34.0, abs(vWorld.x));
      float floodPool = 0.94 + 0.10 * cos((vWorld.z - 50.0) * 0.055) * fieldGlow;
      c *= (0.95 + visibleGrain * ((fine - 0.44) * 0.19 + (tuft - 0.5) * 0.07) + broad * 0.048) * floodPool;
      c += vec3(0.015, 0.022, 0.008) * fieldGlow;
      c = mix(c, c * vec3(1.03, 0.98, 0.93), hashWear * 0.18);
      if (uWeather > 0.5 && uWeather < 1.5) {
        vec3 hRain = normalize(lightKey + viewDir);
        float wetSpec = pow(max(dot(n, hRain), 0.0), 24.0) * (0.20 + 0.12 * fieldGlow);
        c = c * 0.84 + vec3(0.55, 0.68, 0.80) * wetSpec;
      } else if (uWeather > 1.5 && uWeather < 2.5) {
        float snowNoise = smoothstep(0.28, 0.82, fine * 0.55 + tuft * 0.45);
        float snowCover = (0.36 + 0.24 * snowNoise) * (1.0 - hashWear * 0.22);
        c = mix(c, vec3(0.84, 0.89, 0.94), snowCover);
      } else if (uWeather > 2.5) {
        c *= 0.86 + 0.24 * floodPool;
      }
    }
    if (material > 1.5 && material < 2.5) {
      c = mix(c, vColor * 1.12, 0.78);
    }
    if (material > 2.5 && material < 3.5) {
      vec3 h1 = normalize(lightKey + viewDir);
      vec3 h2 = normalize(lightFill + viewDir);
      float spec1 = pow(max(dot(n, h1), 0.0), 42.0);
      float spec2 = pow(max(dot(n, h2), 0.0), 28.0);
      float fresnel = pow(1.0 - max(dot(n, viewDir), 0.0), 3.2);
      c += vec3(0.86, 0.93, 1.0) * spec1 * 0.62 + vec3(0.60, 0.74, 0.92) * spec2 * 0.28;
      c += vec3(0.28, 0.38, 0.50) * fresnel * 0.42;
    }
    if (material > 3.5 && material < 4.5) {
      float rim = pow(1.0 - abs(dot(n, viewDir)), 2.6);
      vec3 h1 = normalize(lightKey + viewDir);
      float sheen = pow(max(dot(n, h1), 0.0), 12.0);
      c += vec3(0.18, 0.24, 0.30) * rim * 0.78 + vec3(0.14, 0.16, 0.18) * sheen * 0.22;
    }
    if (material > 4.5 && material < 5.5) {
      vec3 fibers = floor(vWorld * vec3(96.0, 21.0, 96.0));
      float variation = fract(sin(dot(fibers, vec3(12.91, 53.17, 78.24))) * 43758.55);
      c *= 0.82 + 0.32 * variation;
    }
    ${playerModel ? `if (material > 6.5 && material < 7.5) {
      float edge = abs(fract(vCoatX * 2.6 + 0.5) - 0.5);
      vec3 stripes = mix(vec3(${BEKISHE_STRIPE.join(', ')}), vColor, smoothstep(0.07, 0.17, edge));
      float strength = 1.0 - smoothstep(38.0, 78.0, distanceToEye);
      c = mix(vColor, stripes, strength * 0.88) * shade;
      c += vec3(0.11, 0.08, 0.04) * pow(max(dot(n, lightKey), 0.0), 9.0);
    }` : ''}
    c *= mix(vec3(1.0), vec3(1.14, 1.02, 0.90), uWarmth);
    c += vec3(0.024, 0.014, 0.003) * uWarmth;
    // Filmic broadcast contrast curve
    c = clamp((c * (2.28 * c + 0.08)) / (c * (2.15 * c + 0.54) + 0.06), 0.0, 1.0);
    float fogEnd = uWeather > 0.5 && uWeather < 2.5 ? 210.0 : 255.0;
    float fog = smoothstep(74.0, fogEnd, distanceToEye) * (uWeather > 0.5 && uWeather < 2.5 ? 0.78 : 0.70);
    vec3 fogColor = uWeather > 2.5 ? vec3(0.024, 0.038, 0.072)
      : uWeather > 1.5 ? vec3(0.58, 0.65, 0.73)
      : uWeather > 0.5 ? vec3(0.11, 0.15, 0.20)
      : vec3(0.065, 0.105, 0.155);
    if (uWeather > 2.5) c *= mix(vec3(0.76, 0.82, 0.94), vec3(1.06, 1.04, 1.00), diffKey);
    c = mix(c, fogColor, fog);
    gl_FragColor = vec4(c, 1.0);
  }
`;
const SKY_VERT = `
  attribute vec2 aPosition;
  varying vec2 vCoord;
  void main() {
    vCoord = aPosition * 0.5 + 0.5;
    gl_Position = vec4(aPosition, 0.999, 1.0);
  }
`;
const SKY_FRAG = `
  precision mediump float;
  uniform vec3 uHorizon, uZenith;
  uniform float uWeather;
  varying vec2 vCoord;
  void main() {
    float glowCenter = pow(max(0.0, 1.0 - length((vCoord - vec2(0.50, 0.16)) * vec2(0.95, 1.7))), 1.6);
    float lightLeft = pow(max(0.0, 1.0 - length((vCoord - vec2(0.22, 0.24)) * vec2(2.6, 2.2))), 2.2);
    float lightRight = pow(max(0.0, 1.0 - length((vCoord - vec2(0.78, 0.24)) * vec2(2.6, 2.2))), 2.2);
    vec3 baseH = uHorizon;
    vec3 baseZ = uZenith * 0.92;
    if (uWeather > 0.5 && uWeather < 1.5) {
      baseH = mix(baseH, vec3(0.16, 0.21, 0.27), 0.62);
      baseZ = mix(baseZ, vec3(0.07, 0.10, 0.14), 0.68);
    } else if (uWeather > 1.5 && uWeather < 2.5) {
      baseH = mix(baseH, vec3(0.58, 0.65, 0.74), 0.64);
      baseZ = mix(baseZ, vec3(0.32, 0.40, 0.50), 0.58);
    } else if (uWeather > 2.5) {
      baseH = baseH * 0.32 + vec3(0.03, 0.05, 0.10);
      baseZ = vec3(0.012, 0.020, 0.048);
    }
    float towerBoost = uWeather > 2.5 ? 1.85 : 1.0;
    vec3 horizon = baseH + vec3(0.07, 0.12, 0.17) * glowCenter + vec3(0.12, 0.15, 0.20) * (lightLeft + lightRight) * towerBoost;
    vec3 skyCol = mix(horizon, baseZ, smoothstep(0.02, 0.92, vCoord.y));
    gl_FragColor = vec4(skyCol, 1.0);
  }
`;

function compile(gl, vertexSource, fragmentSource, attributeNames) {
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertexSource], [gl.FRAGMENT_SHADER, fragmentSource]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  attributeNames.forEach((name, i) => gl.bindAttribLocation(program, i, name));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  return {
    program, view: gl.getUniformLocation(program, 'uView'), eye: gl.getUniformLocation(program, 'uEye'),
    horizon: gl.getUniformLocation(program, 'uHorizon'), zenith: gl.getUniformLocation(program, 'uZenith'),
    warmth: gl.getUniformLocation(program, 'uWarmth'), subjects: gl.getUniformLocation(program, 'uSubjects[0]'),
    roofCut: gl.getUniformLocation(program, 'uRoofCut'), crowd: gl.getUniformLocation(program, 'uCrowd'),
    weather: gl.getUniformLocation(program, 'uWeather'), time: gl.getUniformLocation(program, 'uTime'),
  };
}

function upload(gl, data) {
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
  return buffer;
}

const FONT = {
  '0': ['111','101','101','101','111'], '1': ['010','110','010','010','111'], '2': ['111','001','111','100','111'],
  '3': ['111','001','111','001','111'], '4': ['101','101','111','001','001'], '5': ['111','100','111','001','111'],
  '6': ['111','100','111','101','111'], '7': ['111','001','010','010','010'], '8': ['111','101','111','101','111'],
  '9': ['111','101','111','001','111'],
  A: ['01110','11011','11111','11011','11011'], B: ['11110','11011','11110','11011','11110'],
  C: ['01111','11000','11000','11000','01111'], D: ['11110','11011','11011','11011','11110'],
  E: ['11111','11000','11110','11000','11111'], F: ['11111','11000','11110','11000','11000'],
  G: ['01111','11000','11011','11011','01111'], H: ['11011','11011','11111','11011','11011'],
  I: ['111','010','010','010','111'], J: ['00111','00011','00011','11011','01110'],
  K: ['11011','11110','11100','11110','11011'], L: ['11000','11000','11000','11000','11111'],
  M: ['11011','11111','11111','11011','11011'], N: ['11011','11111','11111','11011','11011'],
  O: ['01110','11011','11011','11011','01110'], P: ['11110','11011','11110','11000','11000'],
  Q: ['01110','11011','11011','11110','01111'], R: ['11110','11011','11110','11011','11011'],
  S: ['01111','11000','01110','00011','11110'], T: ['11111','00100','00100','00100','00100'],
  U: ['11011','11011','11011','11011','01110'], V: ['11011','11011','11011','01110','00100'],
  W: ['11011','11011','11111','11111','01010'], X: ['11011','11011','01110','11011','11011'],
  Y: ['11011','11011','01110','00100','00100'], Z: ['11111','00011','00110','01100','11111'],
  '-': ['000','000','111','000','000'],
};
const glyphCache = new Map();
function glyphRectangles(text) {
  if (glyphCache.has(text)) return glyphCache.get(text);
  const columns = [...text].map(ch => FONT[ch] || ['000','000','000','000','000']);
  const width = columns.reduce((total, rows) => total + rows[0].length + 1, -1);
  const rectangles = [];
  let origin = -width / 2;
  for (const rows of columns) {
    const lines = rows[0].length;
    const active = new Map();
    rows.forEach((row, i) => {
      const runs = [...row.matchAll(/1+/g)];
      const previous = new Set(active.keys());
      for (const run of runs) {
        const key = `${run.index}:${run[0].length}`;
        if (active.has(key)) {
          active.get(key)[3]++;
          previous.delete(key);
        } else {
          const rect = [origin + run.index, i - 2.5, run[0].length, 1];
          rectangles.push(rect);
          active.set(key, rect);
        }
      }
      for (const key of previous) active.delete(key);
    });
    origin += lines + 1;
  }
  glyphCache.set(text, rectangles);
  return rectangles;
}

function venueColors(venue) {
  const sky = color(venue.palette.sky, [0.13, .20, .27]);
  const coolTurf = ['blue', 'purple', 'teal'].includes(venue.turf);
  return {
    structure: color(venue.palette.structure, [0.17, .235, .285]),
    trim: color(venue.palette.trim, [0.25, .36, .43]),
    accent: color(venue.palette.accent, [0.30, .60, .68]),
    zenith: tint(sky, [0.024, .040, .076], .70),
    horizon: sky,
    warm: venue.id === BOBOV,
    turfLight: color(venue.field.light, [0.19, .49, .28]),
    turfDark: color(venue.field.dark, [0.15, .405, .238]),
    turfBorder: color(venue.field.border, [0.13, .31, .19]),
    lineOfScrimmage: coolTurf ? [1, .40, .25] : BLUE,
  };
}

function venueCache() {
  let lastKey;
  return (home, away) => {
    const venue = home?.venue;
    const key = `${home?.id}|${home?.city}|${home?.stadium}|${home?.abbr}|${home?.primary}|${home?.secondary}|${venue?.name}|${venue?.turf}|${venue?.roof}/${away?.abbr}|${away?.primary}|${away?.secondary}`;
    if (lastKey === key) return null;
    lastKey = key;
    const profile = getStadium(home);
    return { profile, palette: venueColors(profile) };
  };
}

function venueArchitecture(venue, palette, drawSolid, drawPanel) {
  const { structure, trim, accent } = palette;
  const edge = tint(trim, WHITE, .18);
  const windowColor = tint(palette.horizon, accent, .23);
  const darkGlass = tint(windowColor, DARK, .30);
  const sides = [-1, 1];
  // Keep the landmark silhouettes in view behind the stands from field level.
  const facadeY = y => 13.8 + (y - 13.8) * .57;
  let facade = true;
  const solid = (x, y, z, w, h, d, rgb, material) =>
    drawSolid(x, facade ? facadeY(y) : y, z, w, facade ? h * .57 : h, d, rgb, material);
  const panel = (points, rgb, material) =>
    drawPanel(facade ? points.map(([x, y, z]) => [x, facadeY(y), z]) : points, rgb, material);

  function beam(x1, y1, x2, y2, z, width, depth, rgb, material = 0) {
    const angle = Math.atan2(y2 - y1, x2 - x1);
    const dx = -Math.sin(angle) * width * .5;
    const dy = Math.cos(angle) * width * .5;
    const front = [[x1 + dx, y1 + dy], [x2 + dx, y2 + dy], [x2 - dx, y2 - dy], [x1 - dx, y1 - dy]];
    const near = front.map(([x, y]) => [x, y, z - depth * .5]);
    const far = front.map(([x, y]) => [x, y, z + depth * .5]);
    panel(near, rgb, material);
    panel([...far].reverse(), rgb, material);
    for (let i = 0; i < 4; i++) {
      const next = (i + 1) % 4;
      panel([near[i], far[i], far[next], near[next]], tint(rgb, DARK, .14), material);
    }
  }

  function arch(center, z, bottom, width, height, rgb, thickness, material = 0) {
    let previous = [center + width / 2, bottom];
    for (let i = 1; i <= 8; i++) {
      const angle = Math.PI * i / 8;
      const point = [center + Math.cos(angle) * width / 2, bottom + Math.sin(angle) * height];
      beam(...previous, ...point, z, thickness, .55, rgb, material);
      previous = point;
    }
  }

  if (venue.id === BOBOV && venue.roof === 'dome') {
    facade = false;
    const plaster = [.65, .58, .47];
    const oak = [.38, .24, .14];
    const darkOak = tint(oak, DARK, .36);
    const roofY = BOBOV_CEILING;
    solid(0, roofY + .65, 50, 116, 1.3, 173, tint(plaster, accent, .18), 10);
    for (const side of sides) {
      const z = 50 + side * 85;
      solid(0, 16.1, z, 115.5, 18.8, .75, plaster);
      solid(0, 10.3, z - side * .5, 115, 3.1, .62, darkOak);
      solid(0, 21.55, z - side * .42, 115, .28, .36, oak);
      for (let x = -47; x <= 47; x += 9.4) {
        solid(x, 19.9, z - side * .58, 4.0, 4.3, .34, oak);
        solid(x, 19.9, z - side * .77, 3.45, 3.82, .18, tint(windowColor, WHITE, .23), 2);
        solid(x, 19.9, z - side * .90, .13, 4.02, .17, darkOak);
        solid(x, 19.9, z - side * .90, 3.6, .13, .17, darkOak);
      }
      // Separate wall bays keep their windows and trim aligned in Canvas depth order.
      for (let bay = 0; bay < 17; bay++) {
        const z = -30 + bay * 10;
        solid(side * 57.3, 16.4, z, .78, 18.8, 10, plaster);
        solid(side * 56.82, 11.06, z, .35, 4.2, 10, darkOak);
        solid(side * 56.56, 13.24, z, .22, .24, 10, oak);
        solid(side * 56.56, 22.2, z, .42, .44, 10, oak);
        solid(side * 56.56, 11.05, z - 4.9, .18, 4.15, .16, oak);
        solid(side * 56.63, 17.80, z, .44, 6.25, 3.32, oak);
        solid(side * 56.37, 17.80, z, .14, 5.89, 2.94, tint(windowColor, accent, .48), 2);
        solid(side * 56.26, 17.80, z, .16, 5.93, .112, darkOak);
        for (const y of [16.8, 18.9]) solid(side * 56.26, y, z, .16, .11, 2.97, darkOak);
        solid(side * 56.22, 14.68, z, .52, .18, 3.48, oak);
      }
    }
    const brass = [.46, .291, .122];
    for (let z = -17; z <= 119; z += 22) {
      for (const x of [-18, 18]) {
        solid(x, 22.7, z, .065, 4.4, .065, brass, 10);
        solid(x, 20.41, z, 2.85, .13, .94, brass, 10);
        solid(x, 20.30, z, 2.74, .12, .82, darkOak, 10);
        for (const arm of [-1, 0, 1]) {
          solid(x + arm * .94, 20.10, z, .54, .28, .58, [1, .83, .53], 12);
        }
      }
    }
    for (let z = -27; z < 134; z += 11) {
      solid(0, roofY - .68, z, 115, 1.45, .85, oak, 10);
      for (const x of [-37, -13, 13, 37]) {
        solid(x, roofY - 1.50, z, 4.8, .23, 1.12, tint(oak, DARK, .45), 10);
        solid(x, roofY - 1.65, z, 4.46, .08, .86, [1, .88, .65], 12);
      }
    }
    return;
  }

  for (const side of sides) {
    const end = 50 + 86.5 * side;
    if (venue.id === 'madrid') {
      const brick = tint(structure, [0.75, .31, .18], .58);
      solid(0, 18.8, end + side * 1.7, 92, 1.2, 4, brick);
      solid(0, 27.3, end, 92, 1.0, 3.6, accent);
      for (let x = -39; x <= 39; x += 13) {
        solid(x - 5.6, 21.2, end, 1.65, 5.7, 3.1, brick);
        solid(x + 5.6, 21.2, end, 1.65, 5.7, 3.1, brick);
        arch(x, end, 23.1, 11.2, 3.4, brick, 1.45, 2);
        solid(x, 26.54, end - side * 1.7, 7.9, .21, .20, edge, 2);
      }
      for (let x = -45; x <= 45; x += 2.5) {
        solid(x, 27.8, end, .17, .22, 3.6, tint(brick, DARK, .34));
      }
    } else if (venue.id === 'london') {
      solid(0, 20.2, end + side * 3.6, 92, .65, 1.2, edge);
      for (const x of [-40, -30, -20, -10, 0, 10, 20, 30, 40]) {
        solid(x, 18.8, end, .65, 7.5, .9, trim);
      }
      for (const offset of [0, 3.5, 7]) arch(0, end + side * offset, 21.8, 91, 13.6 - offset * .34, edge, .82, 2);
      for (const x of [-40, -30, -20, -10, 0, 10, 20, 30, 40]) {
        const ceiling = 21.8 + 13.6 * Math.sqrt(1 - (x / 45.5) ** 2);
        solid(x, (21.3 + ceiling) / 2, end, .35, ceiling - 21.3, .32, trim, 2);
        for (const y of [23, 25, 27]) if (y < ceiling - 1) solid(x, y, end - side * .65, 6.2, .23, .14, accent, 2);
      }
    } else if (venue.id === 'jerusalem') {
      const limestone = tint(structure, [0.83, .71, .52], .56);
      for (const x of [-40, -27, 27, 40]) {
        const height = Math.abs(x) === 40 ? 28.6 : 24.8;
        solid(x, height - 5.8, end + side * 1.6, 10.7, 11.6, 5.8, limestone);
        solid(x, height - .5, end + side * 1.6, 11.9, 1.0, 6.1, edge);
        solid(x, height - 3.8, end - side * 1.36, 1.65, 5.1, .20, DARK);
        arch(x, end - side * 1.54, height - 2.4, 2.65, 1.15, trim, .38);
        for (const y of [height - 8.8, height - 6.7]) {
          solid(x, y, end - side * 1.38, 10.3, .12, .22, tint(limestone, DARK, .30));
        }
      }
      for (const y of [15.8, 17.8, 19.8]) {
        solid(0, y, end + side * 3.6, 100 - (y - 15.8) * 3.4, 1.2, 3.8, limestone);
      }
    } else if (venue.id === 'paris') {
      for (let x = -42; x < 42; x += 6) {
        const top = p => 19.8 + 12.6 * Math.sqrt(1 - (p / 48) ** 2);
        const z = end + side * 3.5;
        panel([[x, 17, z], [x + 6, 17, z], [x + 6, top(x + 6), z], [x, top(x), z]],
          tint(darkGlass, accent, x % 4 ? .12 : .23), 2);
        solid(x, (17 + top(x)) / 2, z - side * .12, .23, top(x) - 17, .26, edge, 2);
      }
      arch(0, end + side * 3.35, 19.8, 96, 12.6, edge, .69, 2);
      solid(0, 23.3, end + side * 3.28, 86, .24, .36, edge, 2);
      solid(0, 27.1, end + side * 3.28, 71, .20, .33, edge, 2);
      for (const x of [-25, -12.5, 0, 12.5, 25]) {
        const y = 24.9;
        beam(x - 2.5, y, x, y + 1.9, end + side * 3.05, .18, .25, accent, 2);
        beam(x, y + 1.9, x + 2.5, y, end + side * 3.05, .18, .25, accent, 2);
      }
    } else if (venue.id === 'beijing') {
      const lacquer = tint(structure, [0.74, .13, .12], .55);
      for (let x = -41; x <= 41; x += 8.2) {
        solid(x, 19.1, end, .9, 10.7, 1.1, lacquer, 2);
        solid(x, 22.5, end - side * .63, 2.9, .28, .15, accent, 2);
      }
      for (const [y, width, depth] of [[24.8, 89, 7.2], [27.8, 77, 6.4], [30.5, 61, 4.6]]) {
        solid(0, y, end, width, .70, depth, lacquer);
        solid(0, y + .43, end - side * depth * .48, width + 1.7, .31, .26, accent, 2);
        for (const dir of sides) {
          beam(dir * (width * .5 - 4), y + .48, dir * (width * .5 + 4), y + 1.48,
            end - side * depth * .47, .34, .55, accent, 2);
        }
      }
      for (const x of [-29, -20, 20, 29]) solid(x, 20.8, end - side * 1.3, 1.1, 1.15, .78, [0.91, .29, .13], 2);
    } else if (venue.id === 'tokyo') {
      const cedar = tint(structure, [0.69, .40, .22], .52);
      for (let x = -42; x <= 42; x += 2.3) {
        const height = 10.2 - Math.abs(x) * .08;
        solid(x, 17.4 + height * .5, end + side * 1.9, .43, height, 1.75, cedar);
      }
      for (const [y, width, depth] of [[20.5, 95, 6], [24.4, 86, 8], [28.7, 75, 6]]) {
        solid(0, y, end, width, .42, depth, cedar);
        solid(0, y - .24, end - side * depth * .5, width, .12, .12, accent, 2);
        for (let x = -width / 2 + 1.8; x < width / 2; x += 3.2) {
          solid(x, y + .29, end, .22, .22, depth, tint(cedar, WHITE, .13));
        }
      }
      for (const x of [-34, -25, 25, 34]) solid(x, 22.4, end - side * 1.9, 2.2, .58, .22, edge, 2);
    } else if (venue.id === 'lagos') {
      const bridge = tint(structure, [0.33, .49, .54], .44);
      const cable = tint(accent, WHITE, .38);
      const z = end + side * 7.2;
      solid(0, 18.4, z, 110, 1.25, 4.2, bridge, 2);
      solid(0, 19.21, z - side * 2.16, 111, .18, .18, accent, 2);
      for (const direction of sides) {
        const pier = 30 * direction;
        beam(pier - 3.6, 14.5, pier - 1.2, 35.5, z, .86, 1.25, bridge, 2);
        beam(pier + 3.6, 14.5, pier + 1.2, 35.5, z, .86, 1.25, bridge, 2);
        solid(pier, 35.75, z, 3.65, .50, 1.4, edge, 2);
        for (let index = 1; index <= 5; index++) {
          const y = 25.5 + index * 1.72;
          beam(pier - direction * 1.2, y, pier - direction * (3 + index * 4.1), 19.25, z, .23, .22, cable, 2);
          beam(pier + direction * 1.2, y, pier + direction * (2 + index * 3.6), 19.25, z, .22, .22, cable, 2);
        }
      }
      for (let index = -8; index <= 8; index++) {
        const x = index * 7.8;
        const h = 2.2 + ((index + 9) * 83 % 9) * .53;
        const shore = z + side * 9;
        solid(x, 15.4 + h * .5, shore, 4.1, h, 5.8, tint(palette.horizon, DARK, .46));
        solid(x, 16.3 + h * .47, shore - side * 3, 2.05, .21, .15, index % 3 ? accent : [1, .63, .30], 2);
      }
    } else if (venue.id === 'accra') {
      const sandstone = tint(structure, [0.77, .61, .42], .43);
      const lattice = tint(accent, WHITE, .09);
      const z = end + side * 3;
      for (const direction of sides) {
        const center = 34 * direction;
        solid(center, 19.0, z + side * 1.45, 27.1, 11.5, 4.5, tint(sandstone, DARK, .48));
        solid(center, 26.6, z, 29.6, .54, 8.9, sandstone, 2);
        solid(center, 26.21, z - side * 4.46, 29.7, .28, .17, lattice, 2);
        for (let column = -4; column <= 4; column++) {
          const x = center + column * 2.95;
          solid(x - 1.42, 20.45, z - side * 2.18, .22, 11.5, .32, lattice, 2);
          for (let row = 0; row < 4; row++) {
            const y = 16.3 + row * 2.57;
            const at = z - side * 2.29;
            const finish = (row + column) % 2 ? lattice : tint(sandstone, WHITE, .22);
            beam(x - 1.28, y, x, y + 1.02, at, .23, .17, finish, 2);
            beam(x, y + 1.02, x + 1.28, y, at, .23, .17, finish, 2);
            beam(x + 1.28, y, x, y - 1.02, at, .23, .17, finish, 2);
            beam(x, y - 1.02, x - 1.28, y, at, .23, .17, finish, 2);
          }
        }
      }
      solid(0, 24.8, z, 40, .39, 8.4, sandstone, 2);
      for (let x = -18; x <= 18; x += 6) {
        solid(x, 21.6, z - side * 1.76, .52, 6.0, 1.1, sandstone, 2);
      }
    }
  }

  facade = false;
  if (venue.roof === 'open') return;
  if (venue.roof === 'canopy') {
    for (const side of sides) {
      const overhang = side * 42;
      const wall = side * 57;
      const strip = tint(structure, trim, .52);
      for (let z = -12; z < 112; z += 7.8) {
        panel([[wall, 23.7, z], [wall, 23.7, z + 7.9], [overhang, 18.8, z + 7.9], [overhang, 18.8, z]],
          z % 2 > 1 ? tint(strip, DARK, .15) : strip, 2);
        solid(overhang, 18.7, z + 3.9, .43, .37, 7.9, edge, 2);
        solid(overhang - side * .18, 18.41, z + 3.9, .18, .09, 7.9, accent, 2);
        if (Math.floor((z + 12) / 7.8) % 2 === 0) {
          beam(overhang, 18.6, wall, 23.1, z + .2, .31, .45, trim);
        }
      }
    }
    return;
  }
  const roofHeight = x => 20 + 14 * (1 - (x / 63) ** 2);
  for (let z = -37; z < 136; z += 14.4) {
    for (let x = -63; x < 63; x += 9) {
      const next = x + 9;
      const pane = [[x, roofHeight(x), z], [next, roofHeight(next), z],
        [next, roofHeight(next), z + 14.4], [x, roofHeight(x), z + 14.4]];
      const roofShade = ((x / 9 + Math.round(z / 14.4)) % 3 === 0) ? .36 : .52;
      panel(pane, tint(windowColor, DARK, roofShade), 2);
      beam(x, roofHeight(x) - .16, next, roofHeight(next) - .16, z, .37, .40, edge, 2);
      solid(x, roofHeight(x) - .16, z + 7.2, .24, .25, 14.4, tint(trim, WHITE, .13), 2);
    }
  }
}

function scenery(home, away, venue, palette, capture) {
  const data = [];
  const fans = [];
  let cutaway = 0;
  const box = cube();
  function staticMesh(mesh, position, sizes, rgb, material = 0) {
    for (let i = 0; i < mesh.length; i += 6) {
      data.push(
        position[0] + mesh[i] * sizes[0], position[1] + mesh[i + 1] * sizes[1], position[2] + mesh[i + 2] * sizes[2],
        mesh[i + 3], mesh[i + 4], mesh[i + 5], ...rgb, material,
      );
    }
  }
  const slab = (x, y, z, w, d, rgb, mat) => {
    const position = [x, y, z];
    const size = [w / 2, 1, d / 2];
    if (capture) capture('slab', position, size, rgb, mat);
    else staticMesh(QUAD, position, size, rgb, mat);
  };
  const solid = (x, y, z, w, h, d, rgb, mat = 0) => {
    mat += cutaway;
    const position = [x, y, z];
    const size = [w / 2, h / 2, d / 2];
    if (capture) capture('solid', position, size, rgb, mat);
    else staticMesh(box, position, size, rgb, mat);
  };
  function panel(points, rgb, material = 0) {
    material += cutaway;
    const normal = unit(cross(sub(points[1], points[0]), sub(points[2], points[0])));
    if (capture) {
      capture('panel', scale(points.reduce(add), 1 / points.length), points, rgb, material);
      return;
    }
    for (let i = 1; i < points.length - 1; i++) {
      for (const point of [points[0], points[i], points[i + 1]]) data.push(...point, ...normal, ...rgb, material);
    }
  }
  function flatText(label, x, z, unitX, unitZ, rgb, angle = 0) {
    const quarter = Math.abs(angle) === 1;
    const side = angle < 0 ? -1 : 1;
    for (const [dx, dz, w, d] of glyphRectangles(label)) {
      const u = (dx + w / 2) * unitX;
      const v = -(dz + d / 2) * unitZ;
      slab(x + (quarter ? -v * side : u * side), .022, z + (quarter ? u * side : v * side),
        quarter ? d * unitZ : w * unitX, quarter ? w * unitX : d * unitZ, rgb, 2);
    }
  }
  const asphalt = tint([0.073, 0.103, 0.125], palette.structure, .18);
  slab(0, -.02, 50, 250, 360, asphalt);
  slab(0, -.009, 50, 64, 128, palette.turfBorder, 1);
  for (let z = 0; z < 100; z += 5) {
    const shade = z % 10 === 0 ? palette.turfLight : palette.turfDark;
    slab(0, 0, z + 2.5, WIDTH * 2, 5, shade, 1);
  }
  for (const [z, team, name] of [[-5, home, 'HOME'], [105, away, 'AWAY']]) {
    const base = color(team?.primary, [0.2, .43, .35]);
    const accent = color(team?.secondary, WHITE);
    slab(0, 0, z, WIDTH * 2, 10, tint(base, DARK, .49), 1);
    const endMark = tint(accent, WHITE, .36);
    flatText((team?.abbr || name).toUpperCase().slice(0, 4), 0, z, 1.45, 1.11, endMark, z < 0 ? -2 : 0);
    for (const side of [-1, 1]) {
      slab(side * 22.8, .015, z, 5, .25, endMark, 2);
      for (let dz = -2.2; dz <= 2.2; dz += 4.4) slab(side * 23.8, .015, z + dz, 2, .14, endMark, 2);
    }
  }
  for (const x of [-WIDTH, WIDTH]) slab(x, .021, 50, .29, 120.3, WHITE, 2);
  for (const z of [-10, 0, 100, 110]) slab(0, .021, z, WIDTH * 2, .23, WHITE, 2);
  for (let z = 1; z < 100; z++) {
    if (z % 5 === 0) {
      slab(0, .019, z, WIDTH * 2, z % 10 === 0 ? .14 : .085, WHITE, 2);
    } else {
      for (const x of [-25.9, -3.08, 3.08, 25.9]) slab(x, .019, z, x > -5 && x < 5 ? .62 : .98, .095, WHITE, 2);
    }
    if (z % 10 === 0) {
      const label = String(Math.min(z, 100 - z));
      flatText(label, -19, z + 1.9, .40, .43, WHITE, -1);
      flatText(label, 19, z - 1.9, .40, .43, WHITE, 1);
      for (const side of [-1, 1]) {
        solid(side * 28.2, .16, z, .38, .32, .36, [0.91, .42, .15], 2);
      }
    }
  }
  const logoShade = tint(palette.accent, WHITE, .30);
  for (const side of [-1, 1]) {
    slab(side * 30.8, .002, 50, .18, 119, [0.47, .53, .48]);
    slab(side * 34.5, .006, 50, .12, 125, [0.63, .60, .38]);
    for (let z = 8; z < 95; z += 2.4) slab(side * 29.8, .012, z, .09, .75, [0.52, .64, .56]);
    for (const z of [-10, 0, 100, 110]) solid(side * (WIDTH - .15), .27, z, .24, .54, .24, [1, .38, .13], 2);
    cutaway = 10;
    for (const z of [35, 55, 69]) {
      solid(side * 33, .44, z, 1.1, .29, 8.0, [0.12, .18, .24]);
      solid(side * 33.4, .77, z, .22, .72, 8.0, [0.15, .24, .32]);
    }
    for (const z of [16, 82]) {
      solid(side * 32, .37, z, 1.1, .7, .88, [0.58, .26, .10]);
      solid(side * 32, .75, z, 1.18, .09, .95, [0.71, .36, .15]);
    }
    cutaway = 0;
    slab(side * 6.2, .025, 50, 2.1, .26, logoShade);
    // 2-yard conversion hash marks
    slab(0, .020, side < 0 ? 2 : 98, 1.25, .14, WHITE, 2);
  }
  // Midfield team shield emblem at the 50-yard line
  {
    const midPrimary = color(home?.primary, palette.accent);
    const midSecondary = color(home?.secondary, WHITE);
    slab(0, .016, 50, 8.6, 5.4, tint(midPrimary, DARK, .22), 2);
    slab(0, .018, 50, 7.8, 4.6, tint(midSecondary, WHITE, .25), 2);
    slab(0, .020, 50, 7.1, 3.9, tint(midPrimary, DARK, .08), 2);
    flatText((home?.abbr || 'GD').toUpperCase().slice(0, 3), 0, 50, .82, .72, tint(midSecondary, WHITE, .55), 0);
  }
  for (const z of [-11.1, 111.1]) {
    const post = [0.92, .73, .25];
    solid(0, 1.5, z, .34, 3.0, .34, [0.14, .22, .33]);
    solid(0, 2.42, z, .18, 1.7, .18, post, 2);
    solid(0, 3.34, z, 6.32, .16, .16, post, 2);
    for (const x of [-3.13, 3.13]) solid(x, 6.25, z, .135, 5.95, .135, post, 2);
  }

  let seed = 46129;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  const crowdColors = [
    [0.14, .23, .33], [0.24, .38, .53], [0.18, .42, .45], [0.48, .56, .57],
    [0.36, .44, .58], [0.42, .30, .32], [0.14, .30, .46], [0.49, .44, .37],
    [0.39, .51, .44], [0.17, .27, .39], [0.51, .28, .25], [0.18, .38, .53],
  ];
  const concrete = palette.structure;
  const bobovBleachers = venue.id === BOBOV;
  const slats = [.44, .273, .145];
  const iron = [.24, .225, .218];
  cutaway = 10;
  for (const axis of ['x', 'z']) {
    for (const side of [-1, 1]) {
      const sideline = axis === 'x';
      const start = sideline ? 34.9 : 66;
      const span = sideline ? 126 : 77;
      const center = 50;
      const shape = (depth, y, along, d, h, w, rgb, mat) => {
        if (sideline) solid(side * depth, y, along + center, d, h, w, rgb, mat);
        else solid(along, y, center + side * depth, w, h, d, rgb, mat);
      };
      if (bobovBleachers) {
        shape(start, .82, 0, .48, 1.65, span, tint(iron, DARK, .22));
        shape(start - .27, 1.55, 0, .16, .14, span, slats, 2);
        const block = (span - 9) / 4;
        // Strings follow the stand fronts, with a gentle sag between supports.
        for (let along = -span / 2 + 1; along < span / 2; along += 1.44) {
          const sag = Math.abs(Math.sin((along + span / 2) * Math.PI / 11.52));
          const y = 12.1 - sag * .65;
          shape(start + 6.3, y, along, .09, .105, 1.49, [.24,.16,.105]);
          shape(start + 6.3, y - .15, along, .18, .26, .18, BOBOV_BULB, 2);
        }
        for (let section = 0; section < 4; section++) {
          const left = -span / 2 + section * (block + 3);
          const center = left + block * .5;
          for (let row = 0; row < 12; row++) {
            const depth = start + (row + 1) * 1.33;
            const height = 1.78 + row * .82;
            shape(depth, height - .105, center, 1.16, .21, block, tint(slats, WHITE, row % 2 ? .055 : .12));
            shape(depth - .55, height - .20, center, .105, .26, block, slats, 2);
            for (const post of [left + .25, center, left + block - .25]) {
              shape(depth + .36, height * .5, post, .14, height, .16, iron);
            }
            shape(depth - .11, height + .44, left, 1.3, .077, .10, iron, 2);
            shape(depth + .47, height + .19, left, .12, .83, .11, iron);
            const offset = row % 2 ? .25 : 0;
            const forward = sideline ? [-side, 0] : [0, -side];
            for (let p = left + .45 + offset; p < left + block - .30; p += .68) {
              if (random() < .035) continue;
              const along = p + (random() - .5) * .23;
              const feet = depth + (random() - .5) * .26;
              const position = sideline ? [side * feet, height, along + 50] : [along, height, 50 + side * feet];
              fans.push(bobovFan(position, forward, row, section + (side > 0 ? 2 : 0) + (sideline ? 0 : 1), random));
            }
          }
        }
        continue;
      }
      shape(start, 1.0, 0, .8, 2.0, span, tint(palette.structure, DARK, .47));
      shape(start - .43, 1.51, 0, .10, .76, span, tint(palette.trim, DARK, .40), 2);
      shape(start - .49, 1.92, 0, .11, .07, span, tint(palette.accent, WHITE, .18), 2);
      for (let p = -span / 2 + 2; p < span / 2; p += 4) {
        const led = tint(palette.accent, DARK, (Math.round(p) % 3 === 0) ? .16 : .37);
        shape(start - .49, 1.50, p, .11, .31, 2.7, led, 2);
      }
      for (let row = 0; row < 14; row++) {
        const upper = row >= 8;
        const depth = start + 1.10 * (row + 1) + (upper ? 3.6 : 0);
        const height = 1.95 + .55 * row + (upper ? 2.6 : 0);
        const deck = upper ? tint(concrete, [0.07, .13, .21], .30) : concrete;
        shape(depth, height - .28, 0, 1.1, .56, span + 1, deck);
        shape(depth - .53, height - .22, 0, .14, .16, span + 1, palette.trim);
        for (let p = -span / 2 + 1.1; p < span / 2; p += capture ? 1.93 : .89) {
          if (((p + span / 2 + 4) % 14.6) < 1.7 || random() < .09) continue;
          const shirt = crowdColors[Math.floor(random() * crowdColors.length)];
          const size = .80 + random() * .25;
          const crowdKind = capture ? 5 : 0;
          shape(depth, height + .34 * size, p + (random() - .5) * .20, .30, .62 * size, .46 * size, shirt, crowdKind);
          shape(depth - .026, height + .73 * size, p, .22, .24 * size, .23 * size, tint(shirt, [.58, .52, .44], .37), crowdKind);
        }
      }
      shape(start + 11.9, 7.7, 0, 2.8, .52, span + 2, palette.trim);
      shape(start + 10.45, 7.79, 0, .15, .30, span + 2, tint(palette.accent, DARK, .25), 2);
      shape(start + 21.1, 13.9, 0, 1.05, 2.9, span + 2, tint(palette.structure, DARK, .35));
      shape(start + 20.5, 15.35, 0, 1.45, .28, span + 2, palette.trim);
      for (let p = -span / 2 + 2; p < span / 2; p += 9) {
        shape(start + 20.47, 14.1, p, .16, .69, 6.4, tint(palette.accent, DARK, .40), 2);
      }
    }
  }

  if (!bobovBleachers || venue.roof !== 'dome') {
    for (const x of [-44, 44]) {
      for (const z of [4, 97, 118]) {
        const elevation = 19.5;
        solid(x, elevation / 2, z, .43, elevation, .43, [0.27, .37, .45]);
        solid(x, elevation, z, 5.6, 1.9, 1.1, [0.26, .38, .47]);
        for (let i = -2; i <= 2; i++) {
          for (let j = 0; j < 2; j++) {
            solid(x + i * 1.02, elevation - .45 + j * .85, z, .70, .58, 1.23, [0.91, .97, .99], 2);
          }
        }
      }
    }
  }
  venueArchitecture(venue, palette, solid, panel);
  const sign = (venue.id === 'standard' && !home?.venue?.name ? 'GRIDIRON' : venue.name)
    .normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9 ]/g, '').trim().slice(0, 24) || 'GRIDIRON';
  const lettering = tint(palette.accent, WHITE, .66);
  for (const end of [-1, 1]) {
    const z = 50 + end * 80;
    solid(0, 17.65, z, 37, 7.1, 1.9, tint(palette.structure, DARK, .70));
    solid(0, 17.70, z - end, 35.6, 6.25, .38, tint(palette.trim, DARK, .62), 2);
    solid(0, 14.27, z - end * 1.24, 36, .23, .17, palette.accent, 2);
    const fontWidth = Math.min(.65, 32 / Math.max(1, sign.length * 6));
    for (const [dx, dy, w, h] of glyphRectangles(sign)) {
      solid((dx + w / 2) * fontWidth * end, 17.70 - (dy + h / 2) * .72, z - end * 1.27,
        w * fontWidth, h * .72, .14, lettering, capture ? 6 : 2);
    }
  }
  return { data, fans };
}

const playerCameraProfiles = {
  QB: { height: 16.6, distance: 23, lead: 8, fieldOfView: 1.03, narrowDistance: 1.17, narrowFov: .39, contextWeight: .12 },
  RB: { height: 9.8, distance: 15, lead: 5.8, fieldOfView: 1.02 },
  WR: { height: 8.7, distance: 13.8, lead: 5.1, fieldOfView: 1.06, narrowDistance: 1.05, narrowFov: .31, contextWeight: .31 },
  MLB: { height: 13.5, distance: 18.6, lead: 7.1, fieldOfView: 1.04 },
  CB: { height: 10.6, distance: 15.3, lead: 6.1, fieldOfView: 1.07 },
};

function playerCameraTarget(play, avatar, context, aspect, preSnap) {
  const profile = playerCameraProfiles[avatar.role] || playerCameraProfiles.MLB;
  const direction = avatar.team === play.offense ? 1 : -1;
  const portrait = clamp((1.05 - aspect) * 2, 0, 1);
  const narrow = clamp((1.15 - aspect) * 23, 0, 19);
  const pocket = avatar.role === 'QB';
  const contextOffset = clamp((context.x - avatar.x) * (profile.contextWeight ?? .21), -6.4, 6.4);
  const lateralLead = preSnap ? 0 : clamp((avatar.vx || 0) * .21, -2.1, 2.1);
  const forwardLead = preSnap ? 0 : clamp((avatar.vz || 0) * direction * .19, -1.4, 2.3);
  const distance = profile.distance + narrow * (profile.narrowDistance ?? .66);
  return {
    eye: [avatar.x + contextOffset * .40 - direction * (pocket ? .7 : 1.75), profile.height + narrow * .65, avatar.z - direction * distance],
    center: [avatar.x + contextOffset + lateralLead, .85, avatar.z + direction * (profile.lead + forwardLead)],
    fov: profile.fieldOfView + portrait * (profile.narrowFov ?? .22),
  };
}

function cameraTarget(play, mode, aspect, bobovHome) {
  const center = play.lineOfScrimmage ?? play.yard ?? 35;
  const players = play.players || [];
  const ball = play.ball;
  const carrier = players.find(p => p.id === ball?.carrierId);
  const controlled = players.find(p => p.id === play.controlledId);
  const focus = carrier || controlled || { x: 0, z: center - 3 };
  const preSnap = play.phase === 'pre' || play.phase === 'presnap' || play.phase === 'ready' || play.phase === 'pre-snap' || play.phase === 'setup';
  if (play.specialTeams) {
    const flying = ball?.flight?.kind === 'kick';
    if (play.specialTeams === 'field-goal' || play.specialTeams === 'extra-point') {
      const wide = clamp((1.25 - aspect) * 17, 0, 14);
      const z = flying ? clamp(ball.z,center-7,108) : center-3;
      const x = flying ? clamp(ball.x * .30,-10,10) : 0;
      return {
        eye:[x-8,11.5+wide+(flying?6:0),z-(bobovHome?16.5:18)-wide*.7],
        center:[x,flying?Math.min(9,ball.y*.50):.9,mix(z+7,110,flying ? .31 : .13)],
        fov:1.05+wide*.012,
      };
    }
    const z = flying ? clamp(ball.z, 28, 103) : center;
    const x = flying ? clamp(ball.x * .65, -22, 22) : 0;
    const wide = clamp((1.15-aspect)*13,0,14);
    const approach = bobovHome ? (flying ? 2 : 4.7) : 0;
    return {eye:[x-2,19+wide+(flying?6:0)-approach*.65,z-27-wide+approach],
      center:[x,flying?5:0,z+(flying?9:20)],fov:1.04+wide*.014};
  }
  const throwing = Boolean(ball?.flight) && !carrier;
  const target = players.find(p => p.id === ball?.targetId);
  const flyX = throwing ? mix(ball.x, target?.x ?? ball.x, .25) : focus.x;
  const flyZ = throwing ? mix(ball.z, target?.z ?? ball.z, .27) : focus.z;
  if (mode === 'player') {
    const avatar = players.find(p => p.id === play.avatarId);
    if (avatar) {
      const context = throwing ? { x: flyX } : carrier || ball || { x: 0 };
      return playerCameraTarget(play, avatar, context, aspect, preSnap);
    }
    mode = 'broadcast';
  }
  const direction = !preSnap && play.possession && play.possession !== play.offense ? -1 : 1;
  const stretch = clamp((1.15 - aspect) * 24, 0, 19);
  const portrait = clamp((1.02 - aspect) * 2.1, 0, 1);
  const zoom = throwing ? clamp((Math.abs((target?.z ?? flyZ) - focus.z) - 5) * .22, 0, 8) : 0;
  const focusX = preSnap ? focus.x * .24 : clamp(flyX * .70, -23, 23);
  const focusZ = preSnap ? center - 1.7 : clamp(flyZ, -9, 108);
  if (mode === 'broadcast') {
    const z = focusZ + direction * 5;
    const x = clamp(focusX * .69, -17, 17);
    return { eye: [-39 - stretch * .70 + x * .53, 22 + stretch * .75 + zoom, z - direction * 7], center: [x + 3, .20, z + direction * 2], fov: .95 };
  }
  if (mode === 'all22') {
    const z = clamp(focusZ + direction * 12, 11, 90);
    return { eye: [clamp(focusX * .28, -6, 6), 49 + stretch * 1.54 + zoom, z - direction * 22], center: [0, 0, z + direction * 1], fov: .89 + portrait * .13 };
  }
  if (mode === 'action') {
    const x = clamp(throwing ? mix(controlled?.x ?? focusX, flyX, .60) : (controlled?.x ?? focusX), -25.5, 25.5);
    const z = clamp(throwing ? mix(controlled?.z ?? focusZ, flyZ, .77) : (controlled?.z ?? focusZ), -9, 109);
    return { eye: [x - direction * 2.6, 7.5 + stretch * .63, z - direction * (12 + stretch * .62)], center: [x, .96, z + direction * 4.8], fov: 1.01 };
  }
  const moveUp = clamp(Math.abs(focus.vz || 0) / 8, 0, 1);
  const x = focusX;
  const z = focusZ;
  const close = bobovHome ? 1 - portrait * .43 : 0;
  const height = 15.3 + stretch * .80 + zoom * .70 + moveUp * 1.25 - close * 2.9;
  const distance = 24.2 + stretch * 1.04 + zoom * .91 + moveUp - close * 5.4;
  return {
    eye: [x - direction * 1.05, height, z - direction * distance],
    center: [x * .90, 1.28 - portrait * .55, z + direction * (7.5 + zoom * .35)],
    fov: 1.01 + portrait * .43 + close * (portrait * .14 - .04),
  };
}

function cameraStep(state, target, now, aspect, mode, play, replay) {
  const elapsed = state.last ? clamp((now - state.last) / 1000, .001, .07) : .016;
  state.last = now;
  const reset = !state.camera || state.replay !== replay || play.elapsed < .05 && (
    Math.abs(state.camera.center[2] - target.center[2]) > 38 ||
    mode === 'player' && Math.abs(state.camera.center[0] - target.center[0]) > 24
  );
  if (reset) {
    state.camera = target;
    state.lastBall = null;
    state.ballTrail.length = 0;
  }
  else {
    const switching = state.mode !== mode || state.switchUntil > now;
    if (state.mode !== mode) state.switchUntil = now + 470;
    const easing = 1 - Math.exp(-elapsed * (switching || mode === 'player' ? 7.5 : 5.6));
    const center = tint(state.camera.center, target.center, easing);
    const oldOffset = sub(state.camera.eye, state.camera.center);
    const targetOffset = sub(target.eye, target.center);
    const oldAngle = Math.atan2(oldOffset[0], oldOffset[2]);
    const angleDifference = Math.atan2(targetOffset[0], targetOffset[2]) - oldAngle;
    const angle = oldAngle + Math.atan2(Math.sin(angleDifference), Math.cos(angleDifference)) * easing;
    const distance = mix(Math.hypot(oldOffset[0], oldOffset[2]), Math.hypot(targetOffset[0], targetOffset[2]), easing);
    state.camera = {
      eye: add(center, [Math.sin(angle) * distance, mix(oldOffset[1], targetOffset[1], easing), Math.cos(angle) * distance]),
      center,
      fov: mix(state.camera.fov, target.fov, easing),
    };
  }
  state.mode = mode;
  state.replay = replay;
  state.subjects = cameraSubjects(play);
  let cam = state.camera;
  // Subtle impact shake on hard tackles / big hits and slight sprint FOV punch
  const tackle = play.tackleContact;
  if (tackle && !replay) {
    const tAge = (play.elapsed || 0) - tackle.time;
    if (tAge >= 0 && tAge < 0.24 && (tackle.strength || 0) > 0.35) {
      const mag = (1 - tAge / 0.24) * (tackle.type === 'big-hit' ? 0.38 : 0.20) * tackle.strength;
      const sx = Math.sin(now * 0.085) * mag;
      const sy = Math.cos(now * 0.115) * mag * 0.75;
      cam = { ...cam, eye: [cam.eye[0] + sx, cam.eye[1] + sy, cam.eye[2]], center: [cam.center[0] + sx * 0.5, cam.center[1] + sy * 0.4, cam.center[2]] };
    }
  }
  state.view = frameSubjects(cam, aspect, state.subjects);
  return elapsed;
}

function frameSubjects(camera, aspect, subjects) {
  const { eye, center, fov } = camera;
  const view = viewing(eye, center, aspect, fov);
  const offsets = subjects.map(point => sub(point, eye));
  const requiredTangent = basis => Math.max(0, ...offsets.map(offset => {
    const depth = dot(offset, basis.front);
    if (depth < .5) return Infinity;
    // Reserve room for the player's full silhouette and the ball marker.
    return Math.max((Math.abs(dot(offset, basis.right)) + .55) / (aspect * .87),
      (Math.abs(dot(offset, basis.up)) + 1.20) / .79) / depth;
  }));
  const tangent = Math.tan(fov * .5);
  const required = requiredTangent(view);
  if (required <= tangent) return view;
  if (required <= Math.max(tangent * 1.29, 1.70)) return viewing(eye, center, aspect, 2 * Math.atan(required));
  // Recenter when a long pass, kick or camera transition splits the subjects.
  const direction = unit(offsets.map(unit).reduce(add));
  const aim = add(eye, direction);
  const aimed = viewing(eye, aim, aspect, fov);
  const fitted = requiredTangent(aimed);
  return viewing(eye, aim, aspect, Math.max(fov, 2 * Math.atan(fitted)));
}

function projection(state, x, y, z) {
  if (!state.view) return { x: 0, y: 0, visible: false, depth: 0 };
  const view = state.view;
  const offset = sub([x, y, z], view.eye);
  const depth = dot(offset, view.front);
  if (depth < .15) return { x: 0, y: 0, visible: false, depth };
  const dx = dot(offset, view.right) * view.sx / depth;
  const dy = dot(offset, view.up) * view.f / depth;
  return { x: (dx + 1) * .5 * state.width, y: (1 - dy) * .5 * state.height, visible: Math.abs(dx) <= 1.08 && Math.abs(dy) <= 1.08, depth };
}

function movement(state, x, y) {
  if (!state.view) return { x, z: y };
  const right = unit([state.view.right[0], 0, state.view.right[2]]);
  const forward = unit([state.view.front[0], 0, state.view.front[2]]);
  return { x: x * right[0] + y * forward[0], z: x * right[2] + y * forward[2] };
}

function identity() {
  return [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
}

function palette(team, away) {
  const primary = color(team?.primary, away ? [0.77, .29, .27] : [0.16, .51, .66]);
  const secondary = color(team?.secondary, away ? [.25, .12, .18] : [.10, .19, .31]);
  const bobov = team?.id === BOBOV;
  const awayBekishe = bobov && away;
  const jersey = awayBekishe ? AWAY_BEKISHE : bobov ? COAT :
    away ? tint(WHITE, primary, .11) : tint(primary, [0.26, .50, .54], .13);
  const number = awayBekishe ? DARK : bobov ? tint(secondary, WHITE, .28) : away ? tint(primary, DARK, .45) : WHITE;
  const pants = bobov ? [.079, .087, .112] :
    away ? tint(primary, [0.33, .39, .47], .58) : tint(secondary, [.56, .63, .70], .44);
  return { primary, secondary, jersey, number, pants, bobov, awayBekishe };
}

function bodyType(role) {
  if (['LT', 'LG', 'C', 'RG', 'RT', 'DT'].includes(role)) return [1.11, 1.00, 1.14];
  if (['DE', 'TE', 'MLB', 'OLB'].includes(role)) return [1.04, 1.02, 1.04];
  if (['RB', 'CB', 'FS', 'SS'].includes(role)) return [.92, .96, .94];
  return [.95, 1.02, .94];
}

const ease = value => {
  const t = clamp(value, 0, 1);
  return t * t * (3 - 2 * t);
};

function contactFrame(play, state, now) {
  if (play.phase !== 'dead') {
    state.deadFrame = null;
    return { time: play.elapsed || 0, after: 0 };
  }
  if (state.deadFrame?.play !== play) state.deadFrame = { play, started: now };
  const after = clamp((now - state.deadFrame.started) / 1000, 0, .88);
  return { time: (play.elapsed || 0) + after, after };
}

function gaitStep(cycle, length, stance, clearance) {
  const step = ((cycle % TAU) + TAU) % TAU / TAU;
  if (step < stance) return { z:length*(.5-step/stance), lift:0 };
  const swing = (step-stance)/(1-stance);
  return { z:length*(ease(swing)-.5), lift:Math.sin(swing*Math.PI)*clearance };
}

function bentKnee(hip, ankle, forward, upperLength, lowerLength) {
  const span = sub(ankle,hip);
  const separation = length(span);
  if (separation < .001) return add(hip,scale(forward,upperLength));
  const axis = scale(span,1/separation);
  const reach = clamp(separation,Math.abs(upperLength-lowerLength)+.001,upperLength+lowerLength-.001);
  const along = (upperLength**2-lowerLength**2+reach**2)/(2*reach);
  const bend = unit(sub(forward,scale(axis,dot(forward,axis))));
  return add(add(hip,scale(axis,along)),scale(bend,Math.sqrt(Math.max(0,upperLength**2-along**2))));
}

function pose(player, previous, time, elapsed, celebrating, contact) {
  const speed = Math.hypot(player.vx || 0, player.vz || 0);
  const stride = clamp(speed / 5.7, 0, 1) * (1 - (contact?.stop || 0));
  const initial = player.facing || 0;
  const old = previous || { action: '', started: time, angle: initial, stride: 0, cycle: 0, speed, lean: 0, crouch: 0, roll: 0 };
  if (old.action !== player.action) {
    old.action = player.action;
    old.started = time;
  }
  const dt = time - old.started;
  const phase = player.actionProgress ?? 0;
  const blending = 1 - Math.exp(-elapsed * 13);
  const angleDifference = Math.atan2(Math.sin(initial - old.angle), Math.cos(initial - old.angle));
  const sprint = player.action === 'sprint';
  const stance = sprint ? .43 : .55;
  const stepLength = mix(.38,sprint?1.34:1.14,clamp(speed/8.4,0,1));
  const cadence = clamp(speed*stance/stepLength,0,3.6);
  const acceleration = clamp((speed - old.speed) / Math.max(.01,elapsed),-8,9);
  old.angle += angleDifference * blending;
  old.stride = mix(old.stride, stride, blending);
  old.speed = mix(old.speed,speed,blending);
  old.cycle = (old.cycle + elapsed * cadence * TAU) % TAU;
  let lean = .035 + (sprint ? .29 : .16) * old.stride + acceleration * .009;
  let crouch = (.04 + Math.abs(acceleration)*.006) * old.stride;
  let roll = (Math.sin(old.cycle) * .043 + clamp(angleDifference,-.9,.9)*.21) * old.stride;
  let yaw = Math.sin(old.cycle+.4)*.13*old.stride;
  let arms = null;
  let legs = null;
  let drift = 0;
  const action = player.action;
  if (action === 'stance') {
    const line = ['LT','LG','C','RG','RT','DE','DT'].includes(player.role);
    lean = line ? .56 : .16;
    crouch = line ? .24 : .08;
    if (line) arms = [[-.23, .88, .43], [.24, .83, .45]];
  }
  if (action === 'block') {
    const strike = ease(phase/.3) * (1-ease((phase-.65)/.35));
    crouch = .14 + strike*.04;
    lean = .29 + strike*.20;
    yaw = .11*strike;
    arms = [[-.34, 1.26, .47+strike*.27], [.34, 1.37, .45+strike*.30]];
  }
  if (action === 'shed') {
    const rip = Math.sin(Math.PI * phase);
    lean = .28 + .16 * rip;
    crouch = .13;
    roll = .38 * rip;
    yaw = -.41 * rip;
    arms = [[-.41 - .10*rip, 1.10 + .57 * rip, .47-rip*.21], [.39, 1.43, .31 + .31 * rip]];
  }
  if (action === 'fake' || action === 'mesh' || action === 'handoff') {
    const reach = Math.sin(Math.PI * phase);
    lean = .24 + reach * .23;
    crouch = .10 + reach * .12;
    yaw = (player.fakeSide || 1) * (action === 'fake' ? reach * .54 : -reach * .24);
    arms = [[-.28, 1.14, .21 + reach * .30],[.29, 1.14, .22 + reach * .35]];
  }
  if (action === 'kick') {
    lean = .18 - .38*ease(phase);
    roll = -.24 * Math.sin(phase*Math.PI);
    yaw = -.30 + .57*ease(phase);
    arms = [[-.48-.30*phase, 1.41, .21],[.56+.14*phase, 1.32, -.20]];
  }
  if (action === 'hold') {
    lean = .37;
    crouch = .39;
    arms = [[-.20, .87, .39],[.20, .81, .46]];
  }
  if (action === 'long-snap') {
    lean = .83 + .23*Math.sin(Math.PI*phase);
    crouch = .25;
    legs = { width:.27, stride:.15, lift:0, ground:0 };
    arms = [[-.095, .68, .46 - phase*.69],[.095, .68, .46 - phase*.69]];
  }
  if (action === 'throw') {
    lean = -.09 + .20 * Math.min(dt * 4, 1);
    yaw = -.40 * Math.max(0, 1 - dt * 3.5);
    arms = [[-.29, 1.11, .29], [.40, 1.95 - dt * 1.15, mix(-.15, .70, clamp(dt * 6, 0, 1))]];
  }
  if (action === 'catch' || action === 'jump') {
    lean = -.13;
    arms = [[-.29, 2.00, .39], [.29, 1.99, .38]];
  }
  if (action === 'stiff') {
    const reach = Math.sin(Math.PI * phase);
    const side = player.moveSign || 1;
    arms = [[-.24,1.16,.31],[.24,1.16,.31]];
    arms[side>0?1:0] = [side*(.29+.41*reach),1.26,.29+.21*reach];
    roll = -side*.23*reach;
  }
  if (action === 'juke') {
    const plant = Math.sin(Math.PI * phase);
    roll = (player.moveSign||1)*.46*plant;
    crouch += .20*plant;
    lean += .15*plant;
  }
  if (action === 'spin') yaw = (player.moveSign||1)*TAU*phase;
  if (action === 'truck') { lean = .64; crouch = .16; }
  if (action === 'dive' || action === 'tackle') {
    const reach = Math.sin(Math.PI * Math.min(phase,.8));
    lean = .37+phase*.98;
    crouch = phase*.43;
    arms = [[-.35,1.46+reach*.24,.32+reach*.40],[.35,1.48+reach*.23,.36+reach*.41]];
  }
  if (action === 'hit') {
    const fall = clamp(phase*1.55,0,1);
    lean = -.86*fall;
    roll = .42*fall;
    crouch = .47*fall;
    arms = [[-.49,1.34,.22],[.44,1.27,.35]];
  }
  if (action === 'slide' || action === 'fall') {
    lean = (action === 'slide' ? -1.16 : 1.29) * clamp(dt * 4.5, .22, 1);
    crouch = clamp(dt * 1.8, .05, .54);
  }
  if (contact?.block) {
    const { attack, grip, side, cycle, gap } = contact.block;
    const brace = Math.sin(cycle * 1.7);
    lean = attack ? .39 + grip * .13 : .26 - grip * .15;
    crouch = attack ? .17 : .21;
    roll = (attack ? .07 : -.11) * side;
    const reach = clamp(gap*.62,.34,.88);
    arms = attack
      ? [[-.24 - brace*.06, 1.23 + brace * .10, reach-.03], [.26 + brace*.07, 1.35 - brace * .09, reach]]
      : [[-.43, 1.36 + brace*.08, reach*.78], [.43, 1.26 - brace*.08, reach*.88]];
    legs = { width: .27, stride: attack ? .30 : .19, lift: .075, ground: 0 };
  }
  if (contact?.tackle) {
    const { attack, age, type, side, forward, strength, grounded } = contact.tackle;
    const wrap = ease(age / .12);
    const fall = ease((age - .06) / .36);
    const settle = ease((age - .32) / .28);
    const miss = type === 'escape';
    drift = (attack ? .27 : .46) * (wrap * .35 + fall * .65) * (.68 + strength * .62);
    if (!grounded) drift *= 1 - ease((age - .35) / .31);
    if (attack) {
      lean = .52 + fall * (type === 'drive' ? .88 : .72);
      roll = side * fall * (miss ? .55 : .27);
      crouch = .12 + .50 * fall;
      const reach = .70 - fall * .32;
      arms = [[-.38 + wrap * .18, 1.36, reach], [.38 - wrap * .18, 1.35, reach]];
      if (miss) drift *= 1.18;
    } else {
      const tilt = type === 'sack' ? .94 : 1.21;
      lean = .10 + forward * (.19 + fall * tilt);
      roll = -side * (.19 + .94 * fall);
      crouch = .05 + .50 * fall;
      arms = [[-.48, 1.34 - settle * .10, .29], [.23, 1.14, .32]];
    }
    legs = { width: .19 + fall * .13, stride: .10 * (1 - fall), lift: .17 * (1 - settle) * fall,
      ground: fall, trail: attack ? 1 : forward };
  }
  if (celebrating) {
    lean = -.13;
    crouch = (1 - Math.sin(time * 11)) * .04;
    arms = [[-.58, 1.94 + Math.sin(time * 9) * .15, .15], [.55, 2 + Math.cos(time * 9) * .16, .17]];
  }
  old.lean = mix(old.lean, lean, blending);
  old.crouch = mix(old.crouch, crouch, blending);
  old.roll = mix(old.roll, roll, blending);
  return { state: old, yaw: old.angle + yaw, arms, legs, drift, stance, stepLength };
}

const MODEL = { box: 0, round: 1, ring: 2, flat: 3, cylinder: 4 };
const BASIS = identity();

function geometryFrame(play, settings, state, elapsed, now, append, venuePalette) {
  const players = play.players || [];
  const playersById = new Map(players.map(player => [player.id, player]));
  const ball = play.ball;
  const time = now / 1000;
  const visual = contactFrame(play, state, now);
  const tackle = play.tackleContact;
  const impactAge = tackle ? visual.time - tackle.time : Infinity;
  const impactVisible = impactAge >= 0 && impactAge < .66;
  const groundedTackle = play.phase === 'dead' && tackle &&
    Math.abs(play.elapsed - tackle.time) < .02 && !['escape', 'fumble'].includes(tackle.type);
  const avatar = playersById.get(play.avatarId);
  const los = play.lineOfScrimmage ?? play.yard ?? 35;
  function paintLine(x1, z1, x2, z2, width, rgb, y = .029) {
    const d = [x2 - x1, 0, z2 - z1];
    const facing = unit(d);
    append(MODEL.flat, [(x1 + x2) * .5, y, (z1 + z2) * .5], [width * .5, 1, length(d) * .5], rgb, 2, [cross([0, 1, 0], facing), [0, 1, 0], facing]);
  }
  function fieldMark(z, rgb) {
    if (Number.isFinite(z) && z >= 0 && z <= 100) paintLine(-WIDTH, z, WIDTH, z, .16, rgb);
  }
  if (impactVisible) {
    const intensity = (1 - ease(impactAge / .66)) * (.45 + tackle.strength * .55);
    const dirt = tint(venuePalette.lineOfScrimmage, [.92, .80, .61], .62);
    const grass = tint(venuePalette.lineOfScrimmage, [.11, .23, .12], .69);
    const spread = ease(impactAge / .58);
    const bigHit = tackle.type === 'big-hit' || tackle.type === 'sack';
    const bits = settings.quality === 'low' ? 6 : (bigHit ? 20 : 14);
    for (let index = 0; index < bits; index++) {
      const angle = tackle.angle + index * 2.39996;
      const reach = (.25 + spread * ((bigHit ? 1.45 : 1.08) + (index % 5) * .32)) * (.65 + tackle.strength * .45);
      const height = Math.sin(spread * Math.PI) * ((bigHit ? .34 : .20) + index % 4 * .12);
      const size = (.055 + index % 3 * .022) * intensity * (bigHit ? 1.25 : 1);
      const point = [tackle.x + Math.sin(angle) * reach, .048 + height, tackle.z + Math.cos(angle) * reach];
      const pelletColor = index % 5 === 0 ? WHITE : (index % 3 ? grass : dirt);
      append(MODEL.round, point, [size * 1.35, size, size * .86], pelletColor, index % 5 === 0 ? 2 : 0, BASIS);
    }
  }
  if (!play.specialTeams && !play.isReturn) {
    fieldMark(los, venuePalette.lineOfScrimmage);
    fieldMark(settings.firstDown, GOLD);
  }
  if (settings.showRoutes && !ball?.flight) {
    const art = play.isRun ? (play.routes || []).filter(route=>route.receiverIndex===4) : play.routes || [];
    for (const route of art) {
      const points = route.points || [];
      for (let i = 1; i < points.length; i++) {
        const a = points[i - 1];
        const b = points[i];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const extent = Math.hypot(dx, dz);
        const paint = avatar && avatar.receiverIndex === route.receiverIndex ? AVATAR_BLUE :
          route.receiverIndex === 0 ? GOLD : [0.43, .76, .81];
        for (let d = 0; d < extent; d += 1.21) {
          const aT = d / extent;
          const bT = Math.min(d + .76, extent) / extent;
          paintLine(a.x + dx * aT, a.z + dz * aT, a.x + dx * bT, a.z + dz * bT, .092, paint, .031);
        }
        if (i === points.length - 1 && extent > .01) {
          for (const side of [-1, 1]) {
            const nx = dx / extent;
            const nz = dz / extent;
            paintLine(b.x, b.z, b.x - nx * .75 + nz * side * .44, b.z - nz * .75 - nx * side * .44, .11, paint, .031);
          }
        }
      }
    }
  }
  const home = palette(settings.home, false);
  const away = palette(settings.away, true);
  const targetId = ball?.targetId;
  const result = typeof play.result === 'string' ? play.result : play.result?.type || play.result?.text || '';
  const touchdown = play.result?.returnTouchdown || /touchdown|^td$/i.test(result);
  const low = settings.quality === 'low';
  const skinTones = [[.73, .49, .33], [.50, .31, .23], [.32, .20, .16], [.84, .60, .43], [.63, .41, .26]];
  for (const p of players) {
    const hero = p.id === play.controlledId;
    const careerPlayer = p.id === avatar?.id;
    const targeted = p.id === targetId;
    const pColor = p.team === 'home' ? home : away;
    const y = p.y || 0;
    const celebrating = p.id === ball?.carrierId && touchdown;
    let actor = p;
    let block;
    let contact;
    if ((impactVisible || groundedTackle) && (p.id === tackle.tackler || (p.id === tackle.carrier && tackle.type !== 'escape'))) {
      const attack = p.id === tackle.tackler;
      const angle = tackle.angle - (p.facing || 0);
      const side = Math.sin(angle);
      contact = { attack, age: impactAge, type: tackle.type, side: attack ? (Math.sign(side) || 1) : side, forward: Math.cos(angle),
        strength: tackle.strength, grounded: groundedTackle };
      if (attack) actor = { ...p, facing: tackle.angle };
    } else if (p.blockContact && (play.phase === 'live' || visual.after < .16)) {
      const { blocker, defender, time: contactTime, leverage } = p.blockContact;
      const attack = p.id === blocker;
      const other = playersById.get(attack ? defender : blocker);
      const age = visual.time - contactTime;
      const gap = other ? Math.hypot(other.x - p.x, other.z - p.z) : Infinity;
      if (other?.blockContact?.time === contactTime && other.blockContact.blocker === blocker &&
          age >= 0 && age < .24 && gap < 1.88 &&
          !['shed','tackle','hit','jump'].includes(p.action)) {
        const facing = Math.atan2(other.x - p.x, other.z - p.z);
        actor = { ...p, facing };
        block = { attack, grip: leverage, side: Math.sign(Math.sin(facing - (p.facing || 0))) || 1, cycle: visual.time * 15, gap };
      }
    }
    const stop = play.phase === 'dead' ? ease(visual.after / .22) : 0;
    const priorPose = state.poses.get(p.id);
    const priorPosition = priorPose && Math.hypot(priorPose.x-p.x,priorPose.z-p.z) < 3 ? priorPose : null;
    const animation = pose(actor, priorPosition, time, elapsed, celebrating, { block, tackle: contact, stop });
    animation.state.x = p.x;
    animation.state.z = p.z;
    state.poses.set(p.id, animation.state);
    const { stride, cycle, lean, crouch, roll } = animation.state;
    const dimensions = bodyType(p.role);
    const initial = p.number || 0;
    const skin = skinTones[Math.abs(Number(initial) || 0) % skinTones.length];
    const base = [p.x, y, p.z];
    if (contact) {
      base[0] += Math.sin(tackle.angle) * animation.drift;
      base[2] += Math.cos(tackle.angle) * animation.drift;
    }
    const yaw = animation.yaw;
    const cx = Math.cos(yaw), sx = Math.sin(yaw);
    const rootYaw = p.action === 'spin' ? yaw : animation.state.angle;
    const lx = Math.cos(rootYaw), lz = Math.sin(rootYaw);
    const cp = Math.cos(lean), sp = Math.sin(lean);
    const cr = Math.cos(roll), sr = Math.sin(roll);
    const facing = [[cx * cr + sx * sp * sr, cp * sr, -sx * cr + cx * sp * sr],
      [-cx * sr + sx * sp * cr, cp * cr, sx * sr + cx * sp * cr], [sx * cp, -sp, cx * cp]];
    const legs = [[lx, 0, -lz], [0, 1, 0], [lz, 0, lx]];
    const hip = 0.90 - crouch + (1-Math.cos(cycle*2)) * .023 * stride;
    const local = (point, axes, centerY) => {
      const x = point[0] * dimensions[0], y = point[1] * dimensions[1], z = point[2] * dimensions[2];
      return [
        base[0] + axes[0][0] * x + axes[1][0] * y + axes[2][0] * z,
        base[1] + axes[0][1] * x + axes[1][1] * y + axes[2][1] * z + centerY,
        base[2] + axes[0][2] * x + axes[1][2] * y + axes[2][2] * z,
      ];
    };
    const upper = point => {
      const world = local([point[0], point[1] - .9, point[2]], facing, hip);
      if (contact) world[1] = Math.max(.09, world[1]);
      return world;
    };
    const lower = point => local(point, legs, 0);
    function part(type, point, sizes, rgb, material = 0) {
      append(type, upper(point), sizes.map((v, i) => v * dimensions[i]), rgb, material, facing);
    }
    function limb(a, b, width, depth, rgb, material = 0) {
      const offset = sub(b, a);
      const extent = length(offset);
      const up = scale(offset, 1 / (extent || 1));
      const right = unit(cross(up, Math.abs(up[2]) > .86 ? [1, 0, 0] : [0, 0, 1]));
      const depthAxis = cross(right, up);
      append(MODEL.round, scale(add(a, b), .5), [width, extent * .56, depth], rgb, material, [right, up, depthAxis]);
    }
    const shadow = [base[0] + .10 + y * .12, .025, base[2] + .12 + y * .13];
    append(MODEL.round, shadow, [.49 + y * .10, .007, .46 + stride * .20], [0.075, .16, .091], 0, BASIS);
    if (hero || targeted) {
      const radius = hero ? .84 + Math.sin(time * 5.8) * .048 : .76;
      const ringY = targeted && !hero ? .040 : .048;
      const stam = p.stamina ?? 1;
      const heroRingColor = stam > 0.45 ? LIME : stam > 0.20 ? GOLD : [1.0, 0.32, 0.24];
      append(MODEL.ring, [p.x, ringY, p.z], [radius + .095, 1, radius + .095], [0.09, .14, .10], 2, BASIS);
      append(MODEL.ring, [p.x, ringY + .006, p.z], [radius, 1, radius], hero ? heroRingColor : GOLD, 2, BASIS);
      if (hero && p.action === 'sprint') {
        append(MODEL.ring, [p.x, ringY + .004, p.z], [radius + .19, 1, radius + .19], tint(heroRingColor, WHITE, .35), 2, BASIS);
      }
    } else if ((p.rating || 0) >= 88 && !careerPlayer) {
      append(MODEL.ring, [p.x, .036, p.z], [.66, 1, .66], tint(GOLD, [1.0, .42, .12], .32), 2, BASIS);
    }
    if (p.action === 'shed') {
      const flare = .78 + Math.sin(time * 22) * .12;
      append(MODEL.ring, [p.x, .054, p.z], [flare, 1, flare], AVATAR_BLUE, 2, BASIS);
    }
    if (hero && p.team !== play.offense && ball?.carrierId) {
      const carrier = playersById.get(ball.carrierId);
      if (carrier && Math.hypot(carrier.x - p.x, carrier.z - p.z) < 5.5) {
        const pulse = 1.02 + Math.sin(time * 14) * .08;
        append(MODEL.ring, [carrier.x, .052, carrier.z], [pulse, 1, pulse], [1.0, .28, .20], 2, BASIS);
      }
    }
    if (!low && p.id === ball?.carrierId && ['sprint', 'juke', 'spin'].includes(p.action) && Math.hypot(p.vx || 0, p.vz || 0) > 4.2) {
      const kickColor = tint(venuePalette.lineOfScrimmage, [.14, .26, .12], .72);
      for (let k = 0; k < 3; k++) {
        const phase = (time * 9 + k * 2.1) % 1;
        const backX = p.x - Math.sin(p.facing || 0) * (.32 + phase * .65) + Math.cos((p.facing || 0) + k) * .14;
        const backZ = p.z - Math.cos(p.facing || 0) * (.32 + phase * .65) - Math.sin((p.facing || 0) + k) * .14;
        const lift = Math.sin(phase * Math.PI) * .24;
        const sz = .046 * (1 - phase * .55);
        append(MODEL.round, [backX, .04 + lift, backZ], [sz, sz, sz], kickColor, 0, BASIS);
      }
    }
    if (careerPlayer) {
      append(MODEL.ring, [p.x, .068, p.z], [1.11, 1, 1.11], DARK, 2, BASIS);
      append(MODEL.ring, [p.x, .073, p.z], [1.04, 1, 1.04], AVATAR_BLUE, 2, BASIS);
      const { right, up, front } = state.view;
      const marker = [p.x, y + 2.52, p.z];
      const diamond = [unit(add(right, up)), unit(sub(up, right)), front];
      append(MODEL.box, add(marker, scale(front, .058)), [.21, .21, .020], DARK, 2, diamond);
      append(MODEL.box, marker, [.155, .155, .020], AVATAR_BLUE, 2, diamond);
    }

    const coatMaterial = pColor.awayBekishe ? STRIPED_SILK : 4;
    part(MODEL.round, [0, .99, 0], [.28, .21, .185], pColor.pants);
    part(MODEL.round, [0, 1.23, .015], [.34, .34, .205], pColor.jersey, coatMaterial);
    part(MODEL.round, [0, 1.47, .015], [.36, .16, .225], pColor.jersey, coatMaterial);
    part(MODEL.round, [0, 1.57, .001], [.115, .11, .11], pColor.bobov ? WHITE : DARK);
    if (pColor.bobov) {
      const hair = tint(FUR, DARK, .62 + (initial % 4) * .06);
      part(MODEL.round, [0, 1.782, .018], [.146, .178, .143], skin);
      part(MODEL.round, [0, 1.687, .082], [.126, .091, .102], hair);
      part(MODEL.cylinder, [0, 1.983, .007], [.233, .118, .212], FUR, 5);
      part(MODEL.cylinder, [0, 2.094, .007], [.215, .021, .197], tint(FUR, WHITE, .12), 5);
      part(MODEL.round, [0, 2.112, .007], [.126, .032, .105], hair);
      part(MODEL.round, [0, 1.50, .226], [.075, .105, .013], WHITE, 2);
      part(MODEL.round, [0, 1.128, .155], [.310, .043, .082], DARK, 4);
      for (const side of [-1, 1]) {
        limb(upper([side * .095, 1.58, .195]), upper([side * .027, 1.431, .234]), .029, .018,
          pColor.awayBekishe ? BEKISHE_STRIPE : COAT, 4);
        if (!low) {
          limb(upper([side * .133, 1.82, .059]), upper([side * .133, 1.689, .109]), .024, .029, hair);
          part(MODEL.round, [side * .126, 1.687, .124], [.026, .029, .026], hair);
          part(MODEL.round, [side * .066, 1.800, .145], [.022, .011, .017], DARK);
        }
      }
      if (!low) part(MODEL.round, [0, 1.747, .150], [.035, .037, .031], skin);
    } else {
      part(MODEL.round, [0, 1.77, .008], [.195, .222, .202], pColor.primary, 3);
      part(MODEL.round, [0, 1.729, .130], [.159, .119, .119], pColor.primary, 3);
      part(MODEL.round, [0, 1.755, .187], [.135, .052, .065], [0.035, .054, .068], 3);
      part(MODEL.round, [0, 1.687, .188], [.101, .049, .057], skin);
      part(MODEL.box, [0, 1.70, .247], [.142, .013, .013], WHITE, 2);
      part(MODEL.box, [0, 1.643, .227], [.112, .013, .013], WHITE, 2);
      if (!low) {
        part(MODEL.round, [0, 1.966, -.008], [.033, .012, .125], pColor.secondary, 2);
        for (const side of [-1, 1]) {
          const rail = upper([side * .135, 1.746, .223]);
          const chin = upper([side * .110, 1.643, .227]);
          limb(rail, chin, .012, .012, WHITE, 2);
          part(MODEL.round, [side * .176, 1.765, -.040], [.025, .058, .065], pColor.secondary, 3);
        }
      }
    }
    for (const side of [-1, 1]) {
      const legCycle = cycle + (side > 0 ? Math.PI : 0);
      const wave = Math.sin(legCycle);
      const gait = gaitStep(legCycle,animation.stepLength,animation.stance,p.action==='sprint' ? .39 : .27);
      let footLift = gait.lift*stride;
      let plantedZ = gait.z*stride;
      const wide = animation.legs?.width ?? .16 + crouch * .27;
      const down = animation.legs?.ground ?? 0;
      const trail = down * (animation.legs?.trail || 0);
      const thigh = upper([side * .153, .93, 0]);
      let footX = side*(wide+.035);
      if (animation.legs) {
        footLift = Math.max(0,-wave) * animation.legs.lift * stride;
        plantedZ = side*animation.legs.stride + wave*.18*stride;
      }
      if (p.action === 'kick') {
        const phase = p.actionProgress ?? 0;
        const back = Math.sin(Math.PI*clamp(phase/.63,0,1));
        const through = ease((phase-.36)/.49);
        footX = side * (side === -1 ? .255 : .16);
        footLift = side === -1 ? 0 : .46*back+.72*through;
        plantedZ = side === -1 ? .31 : -.76*back + 1.03*through;
      }
      if (p.action === 'hold') {
        footX = side*.24;
        footLift = 0;
        plantedZ = side === -1 ? -.35 : .35;
      }
      const ankle = lower([footX, .124 + footLift, plantedZ - crouch * .08 - trail * .68]);
      let knee = bentKnee(thigh,ankle,legs[2],.45*dimensions[1],.46*dimensions[1]);
      if (animation.legs?.ground) {
        knee = lower([side*wide,.49-crouch*.51-down*.11,plantedZ*.73+.09+crouch*.39-trail*.35]);
      } else if (p.action === 'hold' && side === -1) {
        knee = lower([footX,.125,.10]);
      }
      limb(thigh, knee, .130 * dimensions[0], .132 * dimensions[2], pColor.pants, 4);
      limb(knee, ankle, .083 * dimensions[0], .087, pColor.pants);
      limb(tint(knee, ankle, .55), ankle, .082 * dimensions[0], .087, pColor.bobov && !pColor.awayBekishe ? DARK : WHITE);
      append(MODEL.round, add(ankle,add(scale(legs[2],.075),[0,-.039,0])), [.088, .074, .178], [0.033, .044, .063], 3, legs);
      if (pColor.bobov) {
        // Split coat tails stay attached to the hip and sway with the animated leg.
        const waist = upper([side * .137, 1.137, -.09]);
        const hem = add(tint(thigh, knee, .83), scale(facing[2], -.16 + wave * stride * .035));
        limb(waist, hem, .192 * dimensions[0], .085, pColor.jersey, coatMaterial);
        part(MODEL.round, [side * .282, 1.44, -.002], [.132, .114, .154], pColor.jersey, coatMaterial);
      } else {
        part(MODEL.round, [side * .294, 1.448, .008], [.168, .178, .212], pColor.jersey, coatMaterial);
        part(MODEL.round, [side * .369, 1.389, .012], [.104, .098, .164], pColor.primary, 4);
        if (!low) {
          part(MODEL.round, [side * .378, 1.425, .012], [.045, .036, .155], pColor.secondary, 2);
        }
      }
      const hand = animation.arms?.[side === -1 ? 0 : 1] ??
        [side * .35, .98 + Math.max(0,-wave) * (p.action==='sprint' ? .32 : .22) * stride, .10 - wave * .42 * stride];
      if (p.id === ball?.carrierId && p.role !== 'QB') {
        if (side === 1 && !animation.arms) { hand[0] = .265; hand[1] = 1.23; hand[2] = .345; }
      }
      const shoulder = upper([side * .348, 1.395, 0]);
      const elbow = upper([side * (Math.max(.37, Math.abs(hand[0])) + .022), mix(1.395, hand[1], .56) - .075, hand[2] * .63 - .10]);
      let wrist = upper(hand);
      if (p.action === 'hold' && ball && !ball.flight) {
        const spot = [ball.x + side*.08,Math.max(.17,(ball.y||0) + (side === 1 ? .10 : .02)),ball.z+.035];
        const gap = Math.hypot(p.x-ball.x,p.z-ball.z);
        if (gap < .92) wrist = tint(wrist,spot,1-ease((gap-.42)/.50));
      }
      limb(shoulder, elbow, .092 * dimensions[0], .092, pColor.bobov ? pColor.jersey : skin, pColor.bobov ? coatMaterial : 0);
      limb(elbow, wrist, .068 * dimensions[0], .069, pColor.bobov ? pColor.jersey : skin, pColor.bobov ? coatMaterial : 0);
      if (pColor.bobov) limb(tint(elbow, wrist, .85), wrist, .056, .062, WHITE);
      append(MODEL.round,wrist,[.077,.082,.073],pColor.bobov ? skin : WHITE,0,facing);
    }

    if (!low || hero || careerPlayer) {
      const label = String(p.number ?? '').slice(-2);
      const numberScale = .042;
      for (const side of [-1, 1]) {
        for (const [dx, dy, w, h] of glyphRectangles(label)) {
          part(MODEL.box, [(dx + w * .5) * numberScale * -side, 1.327 - (dy + h * .5) * numberScale, side * (pColor.bobov ? .248 : .224)],
            [w * numberScale * .5, h * numberScale * .5, .007], pColor.number, 2);
        }
      }
    }
  }

  if (ball) {
    const flying = !ball.carrierId && Boolean(ball.flight);
    if (flying || !ball.carrierId) {
      const altitude = Math.max(0, ball.y || 0);
      append(MODEL.round, [ball.x + .15, .034, ball.z + .15], [.28 + altitude * .04, .007, .23 + altitude * .04], [0.073, .18, .10], 0, BASIS);
      if (flying) {
        append(MODEL.ring, [ball.x, .038, ball.z], [.49, 1, .49], [0.81, .72, .36], 2, BASIS);
        if (ball.flight?.kind === 'pass' && ball.flight.landing) {
          const lx = ball.flight.landing.x;
          const lz = ball.flight.landing.z;
          const prog = clamp((ball.flight.elapsed || 0) / Math.max(0.1, ball.flight.duration || 1), 0, 1);
          const outerR = 1.35;
          const innerR = Math.max(0.22, outerR * (1 - prog * 0.82));
          append(MODEL.ring, [lx, .042, lz], [outerR, 1, outerR], [0.18, 0.78, 1.0], 2, BASIS);
          append(MODEL.ring, [lx, .048, lz], [innerR, 1, innerR], prog > 0.72 ? LIME : GOLD, 2, BASIS);
        }
      }
    }
    const from = state.lastBall;
    let forward = from && flying ? unit([ball.x - from.x, (ball.y || 0) - from.y, ball.z - from.z]) : [0, .10, 1];
    if (length(forward) < .01) forward = [0, .10, 1];
    const right = unit(cross(Math.abs(forward[1]) > .985 ? [0,0,1] : [0,1,0], forward));
    const up = unit(cross(forward, right));
    const spin = time * 18;
    const upright = ball.held === true;
    let axes = flying ? [add(scale(right, Math.cos(spin)), scale(up, Math.sin(spin))),
      add(scale(up, Math.cos(spin)), scale(right, -Math.sin(spin))), forward] : BASIS;
    if (ball.flight?.kind === 'kick') {
      axes = [right,add(scale(up,Math.cos(spin)),scale(forward,-Math.sin(spin))),
        add(scale(forward,Math.cos(spin)),scale(up,Math.sin(spin)))];
    } else if (upright) {
      const tilt = -.16;
      axes = [[1,0,0],[0,Math.sin(tilt),-Math.cos(tilt)],[0,Math.cos(tilt),Math.sin(tilt)]];
    }
    const body = [ball.x, Math.max(.13, ball.y || 0), ball.z];
    if (groundedTackle && ball.carrierId === tackle.carrier) {
      const fall = ease((impactAge - .06) / .36);
      body[0] += Math.sin(tackle.angle) * fall * .34;
      body[1] = mix(body[1], .28, fall);
      body[2] += Math.cos(tackle.angle) * fall * .34;
    }
    append(MODEL.round, body, [.131, .135, .247], [.61, .263, .105], 3, axes);
    append(MODEL.round, add(body, scale(axes[1], .112)), [.023, .023, .109], [0.94, .86, .71], 2, axes);
    if (flying) {
      const depth = dot(sub(body, state.view.eye), state.view.front);
      if (depth > 34) {
        const radius = clamp(depth * .009, .34, .73);
        append(MODEL.ring, body, [radius, 1, radius], [.97, .79, .39], 2,
          [state.view.right, state.view.front, state.view.up]);
      }
      const trail = state.ballTrail;
      if (!from || Math.hypot(ball.x - from.x, ball.z - from.z) > .06) trail.unshift(body);
      if (trail.length > 10) trail.length = 10;
      const trailHead = ball.flight?.throwType === 'bullet' ? [0.55, 0.96, 1.00]
        : ball.flight?.throwType === 'lob' ? [0.42, 0.72, 1.00]
        : [1.00, 0.84, 0.36];
      for (let i = 1; i < trail.length; i++) {
        const size = .052 * (1 - i / 11);
        append(MODEL.round, trail[i], [size, size, size], tint(trailHead, [.28, .42, .48], i / 11), 2, BASIS);
      }
    } else state.ballTrail.length = 0;
    state.lastBall = { x: ball.x, y: ball.y || 0, z: ball.z };
  }
  if (touchdown && !low && play.phase === 'dead') {
    const carrier = playersById.get(ball?.carrierId);
    const cx = carrier?.x ?? ball?.x ?? 0;
    const cz = carrier?.z ?? ball?.z ?? 100;
    const confettiColors = [home.primary, home.secondary, GOLD, WHITE, LIME];
    for (let i = 0; i < 28; i++) {
      const a = i * 2.39996 + time * 0.8;
      const spread = 1.1 + (i % 7) * 0.72 + visual.after * 2.4;
      const h = Math.max(0.15, 2.8 + (i % 5) * 0.85 - visual.after * 1.9 + Math.sin(time * 5 + i) * 0.35);
      const px = cx + Math.sin(a) * spread;
      const pz = cz + Math.cos(a) * spread;
      append(MODEL.box, [px, h, pz], [.11, .025, .07], confettiColors[i % confettiColors.length], 2, BASIS);
    }
  }
  // Live 3D End-Zone Jumbotron Scoreboard
  if (!low && settings.score && settings.home && settings.away) {
    const awayTag = String(settings.away.abbr || 'AWY').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
    const homeTag = String(settings.home.abbr || 'HME').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
    const boardText = `${awayTag} ${settings.score.away ?? 0} - ${settings.score.home ?? 0} ${homeTag}`;
    const gw = Math.min(.42, 31 / Math.max(1, boardText.length * 6));
    for (const end of [-1, 1]) {
      const z = 50 + end * 80 - end * 1.29;
      for (const [dx, dy, w, h] of glyphRectangles(boardText)) {
        append(MODEL.box, [(dx + w * .5) * gw * end, 15.65 - (dy + h * .5) * .36, z],
          [w * gw * .5, h * .18, .08], GOLD, 2, BASIS);
      }
    }
  }
  // Dynamic 3D Weather Particles & Night Stadium Floodlight Beams
  const weather = settings.weather || play.weather || 'clear';
  if (!low && weather === 'rain' && state.camera) {
    const [cx, , cz] = state.camera.center;
    const dropColor = [0.68, 0.80, 0.92];
    for (let i = 0; i < 42; i++) {
      const seed = i * 17.31;
      const rx = cx + (((Math.sin(seed) * 43758.5453) % 1) * 34);
      const rz = cz + (((Math.cos(seed * 1.7) * 23421.631) % 1) * 34);
      const fall = 16 - ((time * 18 + i * 1.37) % 16);
      append(MODEL.box, [rx, fall, rz], [.016, .34, .016], dropColor, 2, BASIS);
    }
  } else if (!low && weather === 'snow' && state.camera) {
    const [cx, , cz] = state.camera.center;
    const flakeColor = [0.92, 0.96, 1.0];
    for (let i = 0; i < 40; i++) {
      const seed = i * 13.73;
      const rx = cx + (((Math.sin(seed) * 43758.5453) % 1) * 36) + Math.sin(time * 1.9 + i) * 1.1;
      const rz = cz + (((Math.cos(seed * 1.3) * 23421.631) % 1) * 36) + Math.cos(time * 1.5 + i) * .8;
      const fall = 15 - ((time * 3.2 + i * 1.13) % 15);
      append(MODEL.round, [rx, fall, rz], [.065, .065, .065], flakeColor, 2, BASIS);
    }
  } else if (!low && weather === 'night' && !venuePalette.warm) {
    const beamColor = [0.76, 0.86, 0.98];
    for (const sx of [-44, 44]) {
      for (const sz of [4, 97, 118]) {
        const dir = unit([-sx * 0.55, -18.5, (50 - sz) * 0.25]);
        const right = unit(cross([0, 1, 0], dir));
        const up = cross(dir, right);
        const mid = [sx + dir[0] * 10, 19.2 + dir[1] * 10, sz + dir[2] * 10];
        append(MODEL.box, mid, [.22, .22, 10.5], beamColor, 2, [right, up, dir]);
      }
    }
  }
}

function meshRenderer(canvas, gl) {
  const instancing = gl.getExtension('ANGLE_instanced_arrays');
  const ground = compile(gl, STATIC_VERT, FRAG(true), ['aPosition', 'aNormal', 'aColor', 'aMaterial']);
  const model = compile(gl, MODEL_VERT, FRAG(false, true), ['aPosition', 'aNormal', 'aRowX', 'aRowY', 'aRowZ', 'aColor']);
  const crowd = compile(gl, bobovCrowdVertex, FRAG(), ['aPosition', 'aColor', 'aArm', 'aFan', 'aPose']);
  const crowdMeshes = instancing ? [false, true].map(detail => [0, 1].map(style => {
    const data = bobovFanMesh(style, detail);
    return { buffer: upload(gl, data), count: data.length / 7 };
  })) : null;
  const fanBuffers = [gl.createBuffer(), gl.createBuffer()];
  const fanCounts = [0, 0];
  const subjectUniform = new Float32Array(9);
  const sky = compile(gl, SKY_VERT, SKY_FRAG, ['aPosition']);
  const skyBuffer = upload(gl, [-1, -1, 3, -1, -1, 3]);
  const meshes = [cube(), ellipsoid(10, 16), annulus(), QUAD, cylinder(24)].map(data => ({ buffer: upload(gl, data), count: data.length / 6 }));
  const simplified = ellipsoid(4, 6);
  const simpleMesh = { buffer: upload(gl, simplified), count: simplified.length / 6 };
  const dynamic = gl.createBuffer();
  const landscape = gl.createBuffer();
  const groups = meshes.map(() => []);
  let staticCount = 0;
  let roofCut = false;
  let weatherCode = 0;
  let frameTime = 0;
  let stadiumPalette;
  const updateVenue = venueCache();

  function setProgram(program, view) {
    gl.useProgram(program.program);
    if (program.view) gl.uniformMatrix4fv(program.view, false, view.matrix);
    if (program.eye) gl.uniform3fv(program.eye, view.eye);
    if (program.warmth) gl.uniform1f(program.warmth, stadiumPalette.warm ? 1 : 0);
    if (program.subjects) gl.uniform3fv(program.subjects, subjectUniform);
    if (program.roofCut) gl.uniform1f(program.roofCut, roofCut ? 1 : 0);
    if (program.weather) gl.uniform1f(program.weather, weatherCode);
    if (program.time) gl.uniform1f(program.time, frameTime);
  }

  function field(settings) {
    const venue = updateVenue(settings.home, settings.away);
    if (!venue) return;
    stadiumPalette = venue.palette;
    const { data, fans } = scenery(settings.home, settings.away, venue.profile, stadiumPalette);
    const byStyle = [[], []];
    for (const fan of fans) byStyle[fan.style].push(fan);
    for (const [style, group] of byStyle.entries()) {
      const mesh = instancing || !group.length ? null : bobovFanMesh(style, false);
      const count = mesh ? mesh.length / 7 : 1;
      const instances = new Float32Array(group.length * (mesh ? 15 : 8) * count);
      let offset = 0;
      for (const fan of group) {
        const pose = [...fan.position, fan.size, ...fan.forward, fan.phase, fan.gesture];
        for (let vertex = 0; vertex < count; vertex++) {
          if (mesh) {
            const start = vertex * 7;
            for (let i = 0; i < 7; i++) instances[offset++] = mesh[start + i];
          }
          instances.set(pose, offset);
          offset += 8;
        }
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, fanBuffers[style]);
      gl.bufferData(gl.ARRAY_BUFFER, instances, gl.STATIC_DRAW);
      fanCounts[style] = group.length * count;
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, landscape);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
    staticCount = data.length / 10;
  }

  function drawScenery(view) {
    gl.disable(gl.DEPTH_TEST);
    setProgram(sky, view);
    if (sky.horizon) gl.uniform3fv(sky.horizon, stadiumPalette.horizon);
    if (sky.zenith) gl.uniform3fv(sky.zenith, stadiumPalette.zenith);
    gl.bindBuffer(gl.ARRAY_BUFFER, skyBuffer);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.DEPTH_TEST);
    setProgram(ground, view);
    gl.bindBuffer(gl.ARRAY_BUFFER, landscape);
    for (let i = 0; i < 4; i++) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, i === 3 ? 1 : 3, gl.FLOAT, false, 40, i * 12);
    }
    gl.drawArrays(gl.TRIANGLES, 0, staticCount);
    gl.disableVertexAttribArray(2);
    gl.disableVertexAttribArray(3);
  }

  function drawCrowd(state, play, quality, now) {
    if (!fanCounts[0] && !fanCounts[1]) return;
    setProgram(crowd, state.view);
    gl.uniform2f(crowd.crowd, (now / 1000 % 256) * Math.PI * 4, crowdResponse(play));
    const detail = Number(quality !== 'low' && Math.min(state.width, state.height) > 600);
    for (let i = 0; i < 5; i++) gl.enableVertexAttribArray(i);
    for (let style = 0; style < 2; style++) {
      if (!fanCounts[style]) continue;
      const mesh = crowdMeshes?.[detail][style];
      gl.bindBuffer(gl.ARRAY_BUFFER, mesh?.buffer || fanBuffers[style]);
      const stride = instancing ? 28 : 60;
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
      gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 12);
      gl.vertexAttribPointer(2, 1, gl.FLOAT, false, stride, 24);
      if (instancing) gl.bindBuffer(gl.ARRAY_BUFFER, fanBuffers[style]);
      gl.vertexAttribPointer(3, 4, gl.FLOAT, false, instancing ? 32 : 60, instancing ? 0 : 28);
      gl.vertexAttribPointer(4, 4, gl.FLOAT, false, instancing ? 32 : 60, instancing ? 16 : 44);
      if (instancing) {
        instancing.vertexAttribDivisorANGLE(3, 1);
        instancing.vertexAttribDivisorANGLE(4, 1);
        instancing.drawArraysInstancedANGLE(gl.TRIANGLES, 0, mesh.count, fanCounts[style]);
      } else gl.drawArrays(gl.TRIANGLES, 0, fanCounts[style]);
    }
    for (let i = 2; i < 5; i++) gl.disableVertexAttribArray(i);
    if (instancing) {
      instancing.vertexAttribDivisorANGLE(3, 0);
      instancing.vertexAttribDivisorANGLE(4, 0);
    }
  }

  function append(type, point, sizes, rgb, material, axes) {
    const data = groups[type];
    for (let i = 0; i < 3; i++) {
      data.push(axes[0][i] * sizes[0], axes[1][i] * sizes[1], axes[2][i] * sizes[2], point[i]);
    }
    data.push(...rgb, material);
  }

  function drawModels(view, quality) {
    setProgram(model, view);
    for (let i = 2; i < 6; i++) {
      if (instancing) {
        gl.enableVertexAttribArray(i);
        instancing.vertexAttribDivisorANGLE(i, 1);
      } else gl.disableVertexAttribArray(i);
    }
    for (let i = 0; i < meshes.length; i++) {
      const data = groups[i];
      if (!data.length) continue;
      const mesh = i === MODEL.round && quality === 'low' ? simpleMesh : meshes[i];
      gl.bindBuffer(gl.ARRAY_BUFFER, mesh.buffer);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
      gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
      if (instancing) {
        gl.bindBuffer(gl.ARRAY_BUFFER, dynamic);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.DYNAMIC_DRAW);
        for (let attr = 2; attr < 6; attr++) gl.vertexAttribPointer(attr, 4, gl.FLOAT, false, 64, (attr - 2) * 16);
        instancing.drawArraysInstancedANGLE(gl.TRIANGLES, 0, mesh.count, data.length / 16);
      } else {
        for (let start = 0; start < data.length; start += 16) {
          for (let attr = 2; attr < 6; attr++) {
            const idx = start + (attr - 2) * 4;
            gl.vertexAttrib4f(attr, data[idx], data[idx + 1], data[idx + 2], data[idx + 3]);
          }
          gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
        }
      }
      data.length = 0;
    }
    for (let i = 2; i < 6; i++) {
      gl.disableVertexAttribArray(i);
      if (instancing) instancing.vertexAttribDivisorANGLE(i, 0);
    }
  }

  return {
    frame(play, settings, state, elapsed, now) {
      field(settings);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      roofCut = stadiumPalette.warm && cutBobovRoof(state.view.eye, state.subjects);
      weatherCode = ({ clear: 0, rain: 1, snow: 2, night: 3 })[settings.weather || play.weather || 'clear'] ?? 0;
      frameTime = now / 1000;
      subjectUniform.fill(-1);
      for (let i = 0; i < state.subjects.length; i++) subjectUniform.set(state.subjects[i], i * 3);
      drawScenery(state.view);
      drawCrowd(state, play, settings.quality, now);
      geometryFrame(play, settings, state, elapsed, now, append, stadiumPalette);
      drawModels(state.view, settings.quality);
    },
    destroy() {
      for (const buffer of [skyBuffer, dynamic, landscape, simpleMesh.buffer, ...meshes.map(mesh => mesh.buffer),
        ...fanBuffers, ...(crowdMeshes?.flat().map(mesh => mesh.buffer) || [])]) gl.deleteBuffer(buffer);
      for (const shader of [ground, model, sky, crowd]) gl.deleteProgram(shader.program);
    },
  };
}

function canvasRenderer(canvas) {
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) return { frame() {}, destroy() {} };
  const css = (rgb, shade = 1) => 'rgb(' + rgb.map(c => Math.round(clamp(c * shade, 0, 1) * 255)).join(' ') + ')';
  const cubeFaces = [
    [[-1,-1,-1], [-1,1,-1], [-1,1,1], [-1,-1,1]],
    [[1,-1,1], [1,1,1], [1,1,-1], [1,-1,-1]],
    [[-1,1,1], [-1,1,-1], [1,1,-1], [1,1,1]],
    [[-1,-1,-1], [-1,1,-1], [1,1,-1], [1,-1,-1]],
    [[1,-1,1], [1,1,1], [-1,1,1], [-1,-1,1]],
  ];
  const worldQuad = [[-1, 0, -1], [1, 0, -1], [1, 0, 1], [-1, 0, 1]];
  const ring = Array.from({ length: 32 }, (_, i) => [Math.cos(TAU * i / 32), 0, Math.sin(TAU * i / 32)]);
  const cap = ring.filter((_, i) => i % 2 === 0).map(([x, , z]) => [x, 1, z]);
  const projectionPoint = (state, point) => projection(state, ...point);

  function path(points, fill, stroke, lineWidth) {
    if (points.some(p => p.depth <= .15)) return;
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
    ctx.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lineWidth; ctx.stroke(); }
  }

  const faceDetails = [
    { axis: 0, side: -1, shade: .92 },
    { axis: 0, side: 1, shade: .69 },
    { axis: 1, side: 1, shade: 1.13 },
    { axis: 2, side: -1, shade: .87 },
    { axis: 2, side: 1, shade: .72 },
  ];
  const skyLayer = typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(1, 1) : globalThis.document?.createElement('canvas');
  const sceneryContext = skyLayer?.getContext('2d', { alpha: false });
  let fieldPieces = [];
  let fans = [];
  let fanAtlas;
  const fanFrameCount = 16;
  const fanSpriteWidth = 44;
  const fanSpriteHeight = 76;
  let stadiumPalette;
  let skyColors;
  let grainColors;
  const updateVenue = venueCache();
  let priorCameraKey = '';
  let lastPaint = 0;

  function worldPath(context, state, points, fill) {
    const view = state.view;
    const screen = [];
    const toCamera = p => {
      const x = p[0] - view.eye[0];
      const y = p[1] - view.eye[1];
      const z = p[2] - view.eye[2];
      return [
        x * view.right[0] + y * view.right[1] + z * view.right[2],
        x * view.up[0] + y * view.up[1] + z * view.up[2],
        x * view.front[0] + y * view.front[1] + z * view.front[2],
      ];
    };
    const append = p => screen.push([(p[0] * view.sx / p[2] + 1) * state.width * .5, (1 - p[1] * view.f / p[2]) * state.height * .5]);
    const near = .30;
    let previous = toCamera(points.at(-1));
    for (const world of points) {
      const point = toCamera(world);
      if ((point[2] < near) !== (previous[2] < near)) {
        const t = (near - previous[2]) / (point[2] - previous[2]);
        append([mix(previous[0], point[0], t), mix(previous[1], point[1], t), near]);
      }
      if (point[2] >= near) append(point);
      previous = point;
    }
    if (screen.length < 3) return;
    if (screen.every(p => p[0] < 0) || screen.every(p => p[0] > state.width) || screen.every(p => p[1] < 0) || screen.every(p => p[1] > state.height)) return;
    context.beginPath();
    context.moveTo(screen[0][0], screen[0][1]);
    for (let i = 1; i < screen.length; i++) context.lineTo(screen[i][0], screen[i][1]);
    context.closePath();
    context.fillStyle = fill;
    context.fill();
  }

  function sceneryPieces(settings) {
    const venue = updateVenue(settings.home, settings.away);
    if (!venue) return;
    stadiumPalette = venue.palette;
    skyColors = [css(stadiumPalette.zenith), css(stadiumPalette.horizon, 1.05), css(stadiumPalette.horizon, 1.35),
      css(tint(stadiumPalette.horizon, DARK, .66))];
    const rgbAlpha = (rgb, alpha) => `rgb(${rgb.map(c => Math.round(clamp(c, 0, 1) * 255)).join(' ')} / ${alpha})`;
    grainColors = [
      rgbAlpha(tint(stadiumPalette.turfLight, WHITE, .15), .42),
      rgbAlpha(tint(stadiumPalette.turfDark, WHITE, .24), .34),
      rgbAlpha(tint(stadiumPalette.turfDark, DARK, .42), .36),
      rgbAlpha(tint(stadiumPalette.turfBorder, DARK, .22), .32),
    ];
    priorCameraKey = '';
    fieldPieces = [];
    ({ fans } = scenery(settings.home, settings.away, venue.profile, stadiumPalette, (type, position, size, rgb, flags) => {
      const cuttable = flags >= 10;
      const roof = flags >= 20;
      const mat = flags % 10;
      const bounds = cuttable ? (type === 'panel' ? [Math.min, Math.max].map(extreme =>
        position.map((_, axis) => extreme(...size.map(point => point[axis])))) :
        [sub(position, size), add(position, size)]) : null;
      if (type === 'panel') {
        fieldPieces.push({ type, position, bounds, roof, points: size, color: css(rgb, mat === 2 ? 1 : .92) });
        return;
      }
      const convert = p => [position[0] + size[0] * p[0], position[1] + size[1] * p[1], position[2] + size[2] * p[2]];
      if (type === 'slab') {
        fieldPieces.push({ type, position, size, color: css(rgb), rgb, material: mat, points: worldQuad.map(convert) });
      } else if (mat === 5) {
        fieldPieces.push({ type: 'crowd', position, size, bounds, color: css(rgb, 1.1) });
      } else if (mat === 6) {
        const side = position[2] > 50 ? -1 : 1;
        const face = cubeFaces[side === -1 ? 3 : 4].map(convert);
        fieldPieces.push({ type: 'sign', position, side, face, bounds, color: css(rgb) });
      } else {
        const faces = cubeFaces.map((face, i) => {
          const { axis, side, shade } = faceDetails[i];
          return {
            points: face.map(convert), axis, side,
            color: css(rgb, mat === 2 ? .88 + shade * .15 : shade),
          };
        });
        fieldPieces.push({ type, position, size, faces, bounds, roof });
      }
    }));
    if (fans.length && !fanAtlas) fanAtlas = createFanAtlas();
    // Keep the grain fixed to the field so motion does not make the turf crawl.
    let grainSeed = 409;
    const grainRandom = () => ((grainSeed = (Math.imul(grainSeed, 1664525) + 1013904223) >>> 0) / 4294967296);
    const grainGroups = [];
    for (let i = 0; i < 1730; i++) {
      const x = (grainRandom() * 2 - 1) * 26.45;
      const z = grainRandom() * 100;
      const w = .018 + grainRandom() * .06;
      const d = .07 + grainRandom() * .13;
      const shade = Math.floor(grainRandom() * 4);
      (grainGroups[shade] ??= []).push([x, z, w, d]);
    }
    fieldPieces.grain = grainGroups;
  }

  function paintFans(state, play, now, settings, solids) {
    const { eye, f } = state.view;
    const low = settings.quality === 'low' || Math.min(state.width, state.height) <= 600;
    const response = crowdResponse(play);
    const every = fanAtlas ? (low ? 2 : 1) : (low ? 3 : 2);
    for (let i = 0; i < fans.length; i += every) {
      const fan = fans[i];
      const [x, y, z] = fan.position;
      const [dx, dz] = fan.forward;
      if ((eye[0] - x) * dx + (eye[2] - z) * dz <= 0) continue;
      const at = projection(state, x, y + .84 * fan.size, z);
      if (!at.visible) continue;
      const time = now / 1000 % 256;
      const zoom = state.height * f * fan.size / (2 * at.depth);
      if (fanAtlas) {
        const cycle = (time + fan.phase / (TAU * 2) + 1) % 1;
        solids.push({ depth: at.depth, fan, at, zoom, sprite: Math.floor(cycle * fanFrameCount), response });
      } else {
        const motion = crowdMotion(time, fan.phase, fan.gesture, response);
        solids.push({ depth: at.depth, fan, at, motion, zoom });
      }
    }
  }

  function createFanAtlas() {
    const width = fanFrameCount * fanSpriteWidth;
    const height = 8 * fanSpriteHeight;
    const atlas = typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(width, height) :
      globalThis.document?.createElement('canvas');
    if (!atlas) return null;
    atlas.width = width;
    atlas.height = height;
    const painter = atlas.getContext('2d');
    if (!painter) return null;
    for (let style = 0; style < 2; style++) {
      for (let gesture = 0; gesture < 4; gesture++) {
        for (let frame = 0; frame < fanFrameCount; frame++) {
          const x = (frame + .5) * fanSpriteWidth;
          const y = (style * 4 + gesture + .52) * fanSpriteHeight;
          drawFan(painter, { at: { x, y }, fan: { style }, zoom: 40,
            motion: crowdMotion(frame / fanFrameCount, 0, gesture, 0) });
        }
      }
    }
    return atlas;
  }

  function drawFan(context, { at, fan, motion, zoom, sprite, response }) {
    if (sprite !== undefined) {
      const stretch = zoom / 40;
      const bounce = response * Math.abs(Math.sin(sprite / fanFrameCount * TAU)) * .085 * zoom;
      context.drawImage(fanAtlas, sprite * fanSpriteWidth, (fan.style * 4 + fan.gesture) * fanSpriteHeight,
        fanSpriteWidth, fanSpriteHeight, at.x - fanSpriteWidth * .5 * stretch, at.y - fanSpriteHeight * .52 * stretch - bounce,
        fanSpriteWidth * stretch, fanSpriteHeight * stretch);
      return;
    }
    const x = at.x + motion.sway * zoom;
    const y = at.y - motion.bounce * zoom;
    const w = .40 * zoom;
    context.fillStyle = '#211a1b';
    context.beginPath();
    context.moveTo(x - w, y + .69 * zoom);
    context.lineTo(x - w * .67, y - .29 * zoom);
    context.lineTo(x + w * .67, y - .29 * zoom);
    context.lineTo(x + w, y + .69 * zoom);
    context.closePath();
    context.fill();
    context.fillStyle = '#ddc092';
    context.fillRect(x - .044 * zoom, y - .28 * zoom, .088 * zoom, .16 * zoom);
    context.fillStyle = '#bd845b';
    context.fillRect(x - .115 * zoom, y - .63 * zoom, .23 * zoom, .33 * zoom);
    for (const side of [-1, 1]) {
      const handX = x + side * (.37 - motion.inward) * zoom;
      const handY = y + (.13 - motion.reach) * zoom;
      context.strokeStyle = '#322626';
      context.lineWidth = Math.max(.65, .109 * zoom);
      context.beginPath();
      context.moveTo(x + side * .18 * zoom, y - .22 * zoom);
      context.lineTo(handX, handY);
      context.stroke();
      context.fillRect(handX - .041 * zoom, handY, .082 * zoom, .075 * zoom);
    }
    context.fillStyle = fan.style === 0 ? 'rgb(96 56 31)' : '#211c1e';
    if (fan.style === 1) context.fillRect(x - .25 * zoom, y - .64 * zoom, .50 * zoom, .073 * zoom);
    context.beginPath();
    context.ellipse(x, y - .70 * zoom, (fan.style === 0 ? .23 : .13) * zoom, .12 * zoom, 0, 0, TAU);
    context.fill();
  }

  function paintField(state, settings, play, now) {
    sceneryPieces(settings);
    const view = state.view;
    const context = sceneryContext || ctx;
    const pixelX = canvas.width / state.width;
    const pixelY = canvas.height / state.height;
    const camera = [...view.eye, ...view.front, view.sx, canvas.width, canvas.height].map(n => Math.round(n * 450)).join(',');
    const action = state.subjects.flat().map(n => Math.round(n * 4)).join(',');
    const key = `${camera}/${action}/${fans.length ? Math.floor(now / 62.5) : 0}`;
    if (skyLayer && sceneryContext && (skyLayer.width !== canvas.width || skyLayer.height !== canvas.height)) {
      skyLayer.width = canvas.width;
      skyLayer.height = canvas.height;
      priorCameraKey = '';
    }
    if (!sceneryContext || key !== priorCameraKey || now - lastPaint > 1600) {
      priorCameraKey = key;
      lastPaint = now;
      context.setTransform(pixelX, 0, 0, pixelY, 0, 0);
      const sky = context.createLinearGradient(0, 0, 0, state.height);
      sky.addColorStop(0, skyColors[0]);
      sky.addColorStop(.25, skyColors[1]);
      sky.addColorStop(.48, skyColors[2]);
      sky.addColorStop(1, skyColors[3]);
      context.fillStyle = sky;
      context.fillRect(0, 0, state.width, state.height);
      for (const piece of fieldPieces) {
        if (piece.type === 'slab' && piece.position[1] < .009) worldPath(context, state, piece.points, piece.color);
      }
      for (let i = 0; i < grainColors.length; i++) {
        context.beginPath();
        for (const [x, z, w, d] of fieldPieces.grain[i]) {
          const p = projection(state, x, .007, z);
          if (!p.visible || p.depth > 71) continue;
          const pixels = state.height * view.f / p.depth * .5;
          context.rect(p.x, p.y, Math.max(.38, w * pixels), Math.max(.36, d * pixels * .36));
        }
        context.fillStyle = grainColors[i];
        context.fill();
      }
      for (const piece of fieldPieces) {
        if (piece.type === 'slab' && piece.position[1] >= .009) worldPath(context, state, piece.points, piece.color);
      }
      const solids = [];
      const blocksView = canvasSightlines(view.eye, state.subjects);
      const roofCut = stadiumPalette.warm && cutBobovRoof(view.eye, state.subjects);
      for (const piece of fieldPieces) {
        if (piece.type === 'slab' || piece.type === 'sign' || piece.roof && roofCut) continue;
        if (piece.bounds && blocksView(...piece.bounds)) continue;
        const at = projection(state, ...piece.position);
        if (piece.type === 'panel') {
          solids.push({ depth: at.depth, points: piece.points, color: piece.color });
        } else if (piece.type === 'crowd') {
          if (!at.visible) continue;
          const zoom = state.height * view.f / at.depth;
          solids.push({ depth: at.depth, at, w: Math.max(.62, (piece.size[0] + piece.size[2]) * .61 * zoom),
            h: Math.max(.65, piece.size[1] * .95 * zoom), color: piece.color });
        } else {
          for (const face of piece.faces) {
            const shift = face.side * piece.size[face.axis];
            if ((view.eye[face.axis] - piece.position[face.axis] - shift) * face.side <= 0) continue;
            if (at.depth < -Math.max(...piece.size)) continue;
            solids.push({ depth: at.depth + view.front[face.axis] * shift, points: face.points, color: face.color });
          }
        }
      }
      paintFans(state, play, now, settings, solids);
      solids.sort((a, b) => b.depth - a.depth);
      for (const item of solids) {
        if (item.fan) drawFan(context, item);
        else if (item.points) worldPath(context, state, item.points, item.color);
        else {
          context.fillStyle = item.color;
          context.fillRect(item.at.x - item.w * .5, item.at.y - item.h * .5, item.w, item.h);
        }
      }
      for (const piece of fieldPieces) {
        if (piece.type === 'sign' && (view.eye[2] - piece.position[2]) * piece.side > 0 && !blocksView(...piece.bounds)) {
          worldPath(context, state, piece.face, piece.color);
        }
      }
      const lightDistance = [4, 97, 118];
      for (const x of [-44, 44]) {
        for (const z of lightDistance) {
          const at = projection(state, x, 19.7, z);
          if (!at.visible) continue;
          const radius = clamp(state.height * 4.7 / at.depth, 16, 103);
          const bloom = context.createRadialGradient(at.x, at.y, 0, at.x, at.y, radius);
          bloom.addColorStop(0, stadiumPalette.warm ? '#ffd5858c' : '#d5f0fa90');
          bloom.addColorStop(.18, stadiumPalette.warm ? '#ffd0a235' : '#98c9db3a');
          bloom.addColorStop(1, '#88b5c900');
          context.fillStyle = bloom;
          context.fillRect(at.x - radius, at.y - radius, radius * 2, radius * 2);
        }
      }
    }
    if (sceneryContext) ctx.drawImage(skyLayer, 0, 0, state.width, state.height);
  }

  return {
    frame(play, settings, state, elapsed, now) {
      ctx.setTransform(canvas.width / state.width, 0, 0, canvas.height / state.height, 0, 0);
      paintField(state, settings, play, now);
      const solids = [];
      geometryFrame(play, settings, state, elapsed, now, (type, point, size, rgb, material, axes) => {
        const world = p => {
          const x = p[0] * size[0], y = p[1] * size[1], z = p[2] * size[2];
          return [
            point[0] + axes[0][0] * x + axes[1][0] * y + axes[2][0] * z,
            point[1] + axes[0][1] * x + axes[1][1] * y + axes[2][1] * z,
            point[2] + axes[0][2] * x + axes[1][2] * y + axes[2][2] * z,
          ];
        };
        const convert = p => projectionPoint(state, world(p));
        const center = projectionPoint(state, point);
        if (type === MODEL.flat) { worldPath(ctx, state, worldQuad.map(world), css(rgb)); return; }
        if (type === MODEL.ring) { path(ring.map(convert), null, css(rgb), clamp(state.height * .11 / center.depth, 1, 4)); return; }
        if (!center.visible) return;
        if (size[1] < .012 && type === MODEL.round) { path(ring.map(convert), css(rgb)); return; }
        if (type === MODEL.box) {
          const eye = sub(state.view.eye, point);
          for (let i = 0; i < cubeFaces.length; i++) {
            const { axis, side, shade } = faceDetails[i];
            if (side * dot(eye, axes[axis]) <= size[axis]) continue;
            const points = cubeFaces[i].map(convert);
            solids.push({ depth: points.reduce((sum, p) => sum + p.depth, 0) / points.length, points, fill: css(rgb, material === 2 ? 1 : shade) });
          }
          return;
        }
        if (type === MODEL.cylinder) {
          const face = (vertices, shade) => {
            const points = vertices.map(convert);
            solids.push({ depth: points.reduce((sum, p) => sum + p.depth, 0) / points.length, points, fill: css(rgb, shade) });
          };
          const eye = sub(state.view.eye, point);
          for (let i = 0; i < cap.length; i++) {
            const a = cap[i], b = cap[(i + 1) % cap.length];
            const x = (a[0] + b[0]) * .5, z = (a[2] + b[2]) * .5;
            if (dot(eye, axes[0]) * x + dot(eye, axes[2]) * z <= 0) continue;
            face([a, b, [b[0], -1, b[2]], [a[0], -1, a[2]]], .90 + x * .09);
          }
          if (dot(eye, axes[1]) > 0) face(cap, 1.19);
          return;
        }
        // The three projected mesh axes describe the ellipse's footprint.
        // Keeping all three makes the football tumble end over end in Canvas too.
        const projected = [convert([1,0,0]),convert([0,1,0]),convert([0,0,1])];
        let xx=0, xy=0, yy=0;
        for (const axis of projected) {
          const x=axis.x-center.x, y=axis.y-center.y;
          xx+=x*x;
          xy+=x*y;
          yy+=y*y;
        }
        const spread = Math.hypot(xx-yy,2*xy);
        const radiusX = Math.sqrt(Math.max(.36,(xx+yy+spread)/2));
        const radiusY = Math.sqrt(Math.max(.36,(xx+yy-spread)/2));
        const angle = .5*Math.atan2(2*xy,xx-yy);
        let stripes;
        if (material === STRIPED_SILK && center.depth < 58 && Math.min(radiusX, radiusY) > 1.2) {
          const side = dot(sub(state.view.eye, point), axes[2]) > 0 ? 1 : -1;
          stripes = [-.72, -.36, 0, .36, .72].map(x => {
            const surface = Math.sqrt(1 - x * x);
            return [convert([x, -surface * .69, side * surface * .67]),
              convert([x, surface * .69, side * surface * .67])];
          });
        }
        solids.push({ depth: center.depth, center, radiusX, radiusY, angle, stripes, fill: css(rgb, material >= 2 ? 1 : .93) });
      }, stadiumPalette);
      solids.sort((a, b) => b.depth - a.depth);
      for (const item of solids) {
        if (item.points) { path(item.points, item.fill); continue; }
        const { center, radiusX, radiusY, angle } = item;
        ctx.beginPath();
        ctx.ellipse(center.x, center.y, radiusX, radiusY, angle, 0, TAU);
        ctx.fillStyle = item.fill;
        ctx.fill();
        if (item.stripes) {
          ctx.beginPath();
          for (const [a, b] of item.stripes) {
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
          }
          ctx.strokeStyle = css(BEKISHE_STRIPE);
          ctx.lineWidth = clamp(Math.min(radiusX, radiusY) * .12, .5, 1.5);
          ctx.stroke();
        }
      }
    },
    destroy() {},
  };
}

export function createRenderer(canvas) {
  const state = { width: 1, height: 1, mode: 'madden', switchUntil: 0, poses: new Map(), ballTrail: [] };
  const opts = { alpha: false, antialias: true, depth: true, powerPreference: 'high-performance' };
  const context = canvas.getContext('webgl', opts) || canvas.getContext('experimental-webgl', opts);
  let engine = context ? meshRenderer(canvas, context) : canvasRenderer(canvas);
  let lost = false;
  const onLost = event => { event.preventDefault(); lost = true; };
  const onRestored = () => {
    engine = meshRenderer(canvas, context);
    lost = false;
  };
  if (context) {
    canvas.addEventListener('webglcontextlost', onLost);
    canvas.addEventListener('webglcontextrestored', onRestored);
  }
  return {
    render(play, settings = {}) {
      if (!play) return;
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      state.width = rect.width;
      state.height = rect.height;
      const dpr = Math.min(globalThis.devicePixelRatio || 1, settings.quality === 'low' ? 1 : 1.65);
      const width = Math.max(1, Math.round(rect.width * dpr));
      const height = Math.max(1, Math.round(rect.height * dpr));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      const now = performance.now();
      const aspect = rect.width / rect.height;
      const mode = settings.camera || 'madden';
      const elapsed = cameraStep(state, cameraTarget(play, mode, aspect, settings.home?.id === BOBOV), now, aspect, mode, play, Boolean(settings.replay));
      if (!lost) engine.frame(play, settings, state, elapsed, now);
    },
    project(x, y, z) { return projection(state, x, y, z); },
    screenMovement(x, y) { return movement(state, x, y); },
    destroy() {
      if (context) {
        canvas.removeEventListener('webglcontextlost', onLost);
        canvas.removeEventListener('webglcontextrestored', onRestored);
      }
      engine.destroy();
    },
  };
}
