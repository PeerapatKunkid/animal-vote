const STATE = /* glsl */ `
precision highp float;
precision highp sampler2D;
uniform mat4 projectionMatrix;
uniform mat4 viewMatrix;
uniform sampler2D uState;
vec4 seatPaint(float seat) { return texelFetch(uState, ivec2(int(seat) * 2, 0), 0); }
vec4 seatExtra(float seat) { return texelFetch(uState, ivec2(int(seat) * 2 + 1, 0), 0); }
`

const PICK_ID = /* glsl */ `
vec3 encodeSeat(float seat) {
  float id = seat + 1.0;
  return vec3(mod(id, 256.0), floor(id / 256.0), 0.0) / 255.0;
}
`

export const capVertex = /* glsl */ `${STATE}${PICK_ID}
in vec2 position;
in float aSeat;
out vec3 vColor;
void main() {
  vec4 paint = seatPaint(aSeat);
  #ifdef PICK
    vColor = encodeSeat(aSeat);
  #else
    vColor = paint.rgb;
  #endif
  gl_Position = projectionMatrix * viewMatrix * vec4(position.x, paint.a, position.y, 1.0);
}`

export const wallVertex = /* glsl */ `${STATE}${PICK_ID}
in vec2 position; // x: along the segment, y: bottom to top
in vec4 aSegment;
in vec2 aInfo;
out vec3 vColor;
void main() {
  vec4 paint = seatPaint(aInfo.x);
  vec2 ground = mix(aSegment.xy, aSegment.zw, position.x);
  #ifdef PICK
    vColor = encodeSeat(aInfo.x);
  #else
    vec2 dir = normalize(aSegment.zw - aSegment.xy + vec2(1e-6));
    float facing = dot(vec2(dir.y, -dir.x), normalize(vec2(-0.75, 0.66)));
    vColor = paint.rgb * (0.66 + 0.16 * facing) * mix(0.84, 1.0, position.y);
  #endif
  gl_Position = projectionMatrix * viewMatrix * vec4(ground.x, paint.a * position.y, ground.y, 1.0);
}`

export const flatFragment = /* glsl */ `
precision highp float;
in vec3 vColor;
out vec4 outColor;
void main() { outColor = vec4(vColor, 1.0); }`

/** Outlines are expanded in screen space, so they stay crisp at any zoom. */
export const lineVertex = /* glsl */ `${STATE}
in vec2 position; // x: along the segment, y: -1 or 1 across it
in vec4 aSegment;
in vec2 aInfo;
uniform vec2 uResolution;
uniform float uPixelRatio;
uniform vec3 uBorder;
uniform vec3 uOutline;
out vec4 vLine;
void main() {
  vec4 paint = seatPaint(aInfo.x);
  float height = paint.a;
  vec4 extra = seatExtra(aInfo.x);
  float alpha = mix(extra.x, 1.0, aInfo.y);
  float width = mix(mix(0.8, 1.5, aInfo.y), 2.4, extra.y) * uPixelRatio;
  vec3 edge = mix(paint.rgb, uBorder, 0.9);
  vLine = vec4(mix(edge, uOutline, extra.y), max(alpha, extra.y));
  if (vLine.a < 0.01) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }

  mat4 pv = projectionMatrix * viewMatrix;
  vec4 a = pv * vec4(aSegment.x, height, aSegment.y, 1.0);
  vec4 b = pv * vec4(aSegment.z, height, aSegment.w, 1.0);
  vec2 delta = (b.xy / b.w - a.xy / a.w) * uResolution;
  vec2 dir = length(delta) > 1e-4 ? normalize(delta) : vec2(1.0, 0.0);
  vec2 offset = vec2(-dir.y, dir.x) * position.y + dir * (position.x * 2.0 - 1.0) * 0.6;
  vec4 clip = mix(a, b, position.x);
  clip.xy += offset * width / uResolution * clip.w;
  clip.z -= 0.0003 * clip.w;
  gl_Position = clip;
}`

export const lineFragment = /* glsl */ `
precision highp float;
in vec4 vLine;
out vec4 outColor;
void main() { outColor = vLine; }`
