const FIELD_MIN = [-31, -.03, -13];
const FIELD_MAX = [31, 2.75, 113];
const SUBJECT_RADIUS = [.62, .75, .62];

export function cameraSubjects(play) {
  const subjects = [];
  if (play.ball) {
    const { x, y, z } = play.ball;
    subjects.push([x, Math.max(.13, y || 0), z]);
  }
  for (const player of play.players || []) {
    if (player.id === play.controlledId || player.id === play.avatarId) {
      subjects.push([player.x, 1.25, player.z]);
    }
  }
  return subjects;
}

export function subjectBounds(subject) {
  return [
    subject.map((value, axis) => value - SUBJECT_RADIUS[axis]),
    subject.map((value, axis) => value + SUBJECT_RADIUS[axis]),
  ];
}

// Canvas rejects whole pieces along sampled sightlines. WebGL trims individual
// fragments by testing the same field volume and subject bounds.
export function intersectsSightline(eye, target, min, max) {
  let entry = 0;
  let exit = 1;
  for (let axis = 0; axis < 3; axis++) {
    const delta = target[axis] - eye[axis];
    if (Math.abs(delta) < .0001) {
      if (eye[axis] < min[axis] || eye[axis] > max[axis]) return false;
      continue;
    }
    const a = (min[axis] - eye[axis]) / delta;
    const b = (max[axis] - eye[axis]) / delta;
    entry = Math.max(entry, Math.min(a, b));
    exit = Math.min(exit, Math.max(a, b));
    if (entry > exit) return false;
  }
  return entry < .995;
}

export function canvasSightlines(eye, subjects) {
  const lines = subjects.flatMap(subject => {
    const [min, max] = subjectBounds(subject);
    return [subject, [subject[0], min[1], subject[2]], [subject[0], max[1], subject[2]],
      [min[0], subject[1], min[2]], [max[0], subject[1], max[2]]];
  });
  for (const x of [-27, 0, 27]) {
    for (const z of [-11, 10, 30, 50, 70, 90, 111]) lines.push([x, .05, z]);
  }
  return (min, max) => lines.some(target => intersectsSightline(eye, target, min, max));
}

export const BOBOV_CEILING = 25.6;

export function cutBobovRoof(eye, subjects) {
  return eye[1] > BOBOV_CEILING - 1.8 || subjects.some(point => point[1] > BOBOV_CEILING - 1.8);
}

export const sceneryCutawayShader = `
  uniform vec3 uSubjects[3];
  uniform float uRoofCut;

  bool coversBox(vec3 inverseRay, vec3 low, vec3 high) {
    vec3 a = (low - uEye) * inverseRay;
    vec3 b = (high - uEye) * inverseRay;
    vec3 entry = min(a, b);
    vec3 exit = max(a, b);
    float first = max(max(entry.x, entry.y), entry.z);
    float last = min(min(exit.x, exit.y), exit.z);
    // The scenery fragment is at t=1. Leave scenery behind play intact.
    return last >= max(first, 1.001);
  }

  bool coversPlay(vec3 world) {
    vec3 delta = world - uEye;
    vec3 inverseRay = mix(vec3(-1.0), vec3(1.0), step(vec3(0.0), delta)) / max(abs(delta), vec3(0.0001));
    if (coversBox(inverseRay, vec3(${FIELD_MIN.map(v => Number.isInteger(v) ? v.toFixed(1) : v).join(', ')}),
                              vec3(${FIELD_MAX.map(v => Number.isInteger(v) ? v.toFixed(1) : v).join(', ')}))) return true;
    for (int i = 0; i < 3; i++) {
      vec3 point = uSubjects[i];
      if (point.y < 0.0) continue;
      if (coversBox(inverseRay, point - vec3(${SUBJECT_RADIUS.join(', ')}),
                                point + vec3(${SUBJECT_RADIUS.join(', ')}))) return true;
    }
    return false;
  }
`;
