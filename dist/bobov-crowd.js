const COAT = [.122, .115, .125];
const LAPEL = [.21, .19, .185];
const WHITE = [.92, .85, .72];
const SKIN = [.73, .49, .34];
const FUR = [.36, .216, .117];
const BLACK = [.095, .089, .09];
const SHOE = [.064, .055, .06];
export const BOBOV_BULB = [1, .70, .35];

export function bobovFan(position, forward, row, section, random, theme = 'bobov') {
  const style = random() < .72 ? 0 : 1;
  const size = .76 + random() * .24;
  // Adjacent fans share the beat. Sections alternate between gestures.
  const gesture = (section + Math.floor(row / 3) + (random() < .22 ? 1 : 0)) % 4;
  return { position, forward, size, style, gesture, theme, phase: section * .41 + (random() - .5) * .58 };
}

export function crowdMotion(time, phase, gesture, response) {
  const beat = time * (Math.PI * 4) + phase;
  const clap = gesture === 0 ? (.5 + .5 * Math.cos(beat)) ** 2 : 0;
  const dance = gesture === 2 || gesture === 3;
  return {
    sway: Math.sin(beat * .5) * (gesture === 1 || dance ? .18 : .075),
    bounce: Math.abs(Math.sin(beat * .5)) * (dance ? .21 : .061) * (1 + response * .4),
    reach: gesture === 3 ? .56 + Math.sin(beat * .5) * .23
      : gesture === 2 ? .18 + Math.sin(beat * .5) * .11 : .02,
    inward: clap * .275,
  };
}

export function crowdResponse(play) {
  if (play.result?.type === 'touchdown' || play.result?.returnTouchdown) return 1;
  if (play.phase === 'dead' || play.ball?.flight) return .45;
  return 0;
}

// A faceted standing figure, with the arms weighted from shoulder to hand.
// Two meshes share the same body and differ in hat silhouette.
export function bobovFanMesh(style, detailed, theme = 'bobov') {
  const vertices = [];
  const festival = theme === 'breslov';
  const hilltop = theme === 'hilltop';
  const coat = festival ? (style === 0 ? [.10, .30, .80] : [.78, .18, .25])
    : hilltop ? (style === 0 ? [.29, .40, .24] : [.62, .39, .20]) : COAT;
  const lapel = festival ? (style === 0 ? [.96, .75, .16] : [.94, .88, .67])
    : hilltop ? [.84, .81, .68] : LAPEL;
  function shape(points, color, depth = 0, weight = 0) {
    for (let i = 1; i < points.length - 1; i++) {
      for (const [x, y, influence = weight] of [points[0], points[i], points[i + 1]]) {
        vertices.push(x, y, depth, ...color, influence);
      }
    }
  }
  function rect(x, y, w, h, color, depth) {
    shape([[x,y], [x+w,y], [x+w,y+h], [x,y+h]], color, depth);
  }
  rect(-.19, .02, .14, .38, SHOE, .02);
  rect(.05, .02, .14, .38, SHOE, .02);
  shape([[-.418,.15], [.418,.15], [.262,1.11], [.12,1.22], [-.12,1.22], [-.262,1.11]], coat);
  shape([[-.125,1.19], [.125,1.19], [0,.87]], lapel, .012);
  shape([[-.046,1.19], [.046,1.19], [0,1.005]], WHITE, .02);
  shape([[-.109,1.192], [.11,1.192], [.139,1.30], [.127,1.47], [-.129,1.47], [-.142,1.30]], SKIN, .017);
  shape([[-.118,1.29], [0,1.165], [.126,1.31], [0,1.265]], tintBeard(style), .026);
  for (const side of [-1, 1]) {
    shape([[side*.16,1.16], [side*.28,1.105], [side*.405,.77,side], [side*.31,.72,side],
      [side*.265,.94,side*.5]], lapel, .035);
    shape([[side*.32,.78], [side*.41,.78], [side*.415,.69], [side*.34,.67]], SKIN, .045, side);
    if (detailed) {
      rect(side*.128 - .016, 1.245, .032, .18, tintBeard(style), .032);
    }
  }
  if (hilltop) {
    const kippah = style === 0 ? [.10,.20,.43] : [.25,.25,.23];
    shape([[-.16,1.43], [-.13,1.55], [.13,1.55], [.16,1.43]], kippah, .044);
  } else if (festival && style === 0) {
    shape([[-.17,1.43], [-.145,1.60], [.145,1.60], [.17,1.43]], BLACK, .044);
    shape([[-.25,1.45], [.25,1.45], [.22,1.405], [-.23,1.405]], [.09,.14,.29], .055);
  } else if (style === 0 && !festival) {
    shape([[-.235,1.43], [-.226,1.60], [-.185,1.662], [.19,1.662], [.229,1.605], [.235,1.43]], FUR, .044);
    rect(-.22, 1.432, .44, .045, [.22,.123,.066], .056);
    if (detailed) for (let x = -.19; x < .21; x += .10) rect(x, 1.49, .025, .115, [.42,.275,.163], .056);
  } else {
    shape([[-.148,1.42], [-.122,1.625], [.126,1.625], [.149,1.42]], BLACK, .045);
    shape([[-.258,1.43], [.265,1.46], [.231,1.405], [-.244,1.389]], [.153,.138,.13], .055);
  }
  if (detailed) {
    rect(-.20, .63, .40, .033, LAPEL, .025);
    for (let y = .55; y < .91; y += .16) rect(-.014, y, .028, .023, [.27,.236,.19], .026);
  }
  return vertices;
}

function tintBeard(style) {
  return style ? [.18, .135, .099] : [.27, .178, .117];
}

export const bobovCrowdVertex = `
  attribute vec3 aPosition, aColor;
  attribute float aArm;
  attribute vec4 aFan, aPose;
  uniform mat4 uView;
  uniform vec3 uEye;
  uniform vec2 uCrowd;
  varying vec3 vWorld, vNormal, vColor;
  varying float vMaterial;
  void main() {
    // Faces point toward the field. Remove the back of any stand the
    // camera is looking through before it reaches the rasterizer.
    if (dot(uEye.xz - aFan.xz, aPose.xy) <= 0.0) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }
    float gesture = aPose.w;
    float beat = uCrowd.x + aPose.z;
    float pulse = sin(beat * 0.5);
    float clap = gesture < 0.5 ? pow(0.5 + 0.5 * cos(beat), 2.0) : 0.0;
    float bounce = abs(pulse) * (gesture > 1.5 ? 0.21 : 0.061) * (1.0 + uCrowd.y * 0.4);
    float reach = gesture > 2.5 ? 0.56 + pulse * 0.23 : (gesture > 1.5 ? 0.18 + pulse * 0.11 : 0.02);
    vec3 point = aPosition;
    point.x += point.y * pulse * (gesture > 0.5 ? 0.18 : 0.075) - aArm * clap * 0.275;
    point.y += bounce * min(1.0, point.y * 2.0) + abs(aArm) * reach;
    // Keep faces legible from oblique end-zone cameras.
    vec2 toEye = uEye.xz - aFan.xz;
    vec2 forward = normalize(aPose.xy + toEye / max(length(toEye), 0.001) * 0.85);
    vec2 right = vec2(forward.y, -forward.x);
    vWorld = aFan.xyz + aFan.w * vec3(right.x * point.x + forward.x * point.z,
                                       point.y, right.y * point.x + forward.y * point.z);
    vNormal = vec3(forward.x, 0.47, forward.y);
    vColor = aColor * (0.93 + 0.13 * sin(aFan.x * 7.2 + aFan.z * 11.8 + aFan.y * 21.2));
    vMaterial = 12.0;
    gl_Position = uView * vec4(vWorld, 1.0);
  }
`;
