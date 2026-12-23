export const VERTEX_BITS = 17
export const VERTEX_BYTES = 20
export const PLACE_BYTES = 48
export const PLACE_FLOATS = PLACE_BYTES / 4
export const MOOD_BYTES = 16

export const PLACED = `
struct Vertex {
  x: f32,
  y: f32,
  z: f32,
  normal: u32,
  look: u32
};

struct Place {
  at: vec3f,
  size: f32,
  turn: vec2f,
  lamp: f32,
  seed: f32,
  vertex: u32,
  corner: u32
};

struct Mood {
  lean: vec2f,
  lamps: u32
};

@group(1) @binding(0) var<storage, read> vertices: array<Vertex>;
@group(1) @binding(1) var<storage, read> places: array<Place>;
@group(1) @binding(2) var<storage, read> moods: array<Mood>;

struct Placed {
  wp: vec3f,
  wn: vec3f,
  lp: vec3f,
  ln: vec3f,
  look: vec4f,
  lamp: f32,
  seed: f32,
  lamps: u32
};

fn placed(index: u32, instance: u32) -> Placed {
  let k = (index >> ${VERTEX_BITS}u) + instance;
  let t = places[k];
  let v = vertices[t.vertex + (index & ${(1 << VERTEX_BITS) - 1}u)];
  let mood = moods[k];
  var o: Placed;
  o.lp = vec3f(v.x, v.y, v.z);
  o.ln = unpack4x8snorm(v.normal).xyz;
  o.look = unpack4x8unorm(v.look);
  o.lamp = t.lamp;
  o.seed = t.seed;
  o.lamps = mood.lamps;
  let c = t.turn.x;
  let s = t.turn.y;
  var q = o.lp * t.size;
  q += vec3f(mood.lean.x, 0.0, mood.lean.y) * q.y * q.y;
  o.wp = vec3f(q.x * c + q.z * s, q.y, -q.x * s + q.z * c) + t.at;
  o.wn = vec3f(o.ln.x * c + o.ln.z * s, o.ln.y, -o.ln.x * s + o.ln.z * c);
  return o;
}
`
