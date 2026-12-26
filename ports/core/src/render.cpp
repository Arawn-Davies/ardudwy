#include "render.h"

#include <algorithm>
#include <cmath>
#include <cstdio>
#include <stdexcept>
#include <string>

#include <glm/gtc/type_ptr.hpp>

#include "gl.h"

glm::vec3 rgb(uint32_t hex) {
  // sRGB hex to linear, as the shader lights in linear and writes sRGB
  auto lin = [](float c) { return c <= 0.04045f ? c / 12.92f : std::pow((c + 0.055f) / 1.055f, 2.4f); };
  return {lin(((hex >> 16) & 255) / 255.0f), lin(((hex >> 8) & 255) / 255.0f), lin((hex & 255) / 255.0f)};
}

void Geometry::add(const Geometry& o) {
  const uint32_t base = uint32_t(v.size());
  v.insert(v.end(), o.v.begin(), o.v.end());
  for (uint32_t k : o.i) i.push_back(base + k);
}

long long gpuBytes = 0;

bool Mesh::refill(const Geometry& g) {
  if (!ready() || g.v.size() * sizeof(Vertex) + g.i.size() * sizeof(uint32_t) != bytes) return false;
  glBindBuffer(GL_ARRAY_BUFFER, vbo);
  glBufferSubData(GL_ARRAY_BUFFER, 0, GLsizeiptr(g.v.size() * sizeof(Vertex)), g.v.data());
  glBindBuffer(GL_ARRAY_BUFFER, 0);
  return true;
}

void Mesh::upload(const Geometry& g) {
  free();
  if (g.empty()) return;
  lo = hi = glm::vec3(g.v[0].x, g.v[0].y, g.v[0].z);
  for (const auto& p : g.v) {
    lo = glm::min(lo, glm::vec3(p.x, p.y, p.z));
    hi = glm::max(hi, glm::vec3(p.x, p.y, p.z));
  }
  glGenVertexArrays(1, &vao);
  glBindVertexArray(vao);
  glGenBuffers(1, &vbo);
  glBindBuffer(GL_ARRAY_BUFFER, vbo);
  glBufferData(GL_ARRAY_BUFFER, GLsizeiptr(g.v.size() * sizeof(Vertex)), g.v.data(), GL_STATIC_DRAW);
  glGenBuffers(1, &ibo);
  glBindBuffer(GL_ELEMENT_ARRAY_BUFFER, ibo);
  glBufferData(GL_ELEMENT_ARRAY_BUFFER, GLsizeiptr(g.i.size() * sizeof(uint32_t)), g.i.data(), GL_STATIC_DRAW);
  bytes = g.v.size() * sizeof(Vertex) + g.i.size() * sizeof(uint32_t);
  gpuBytes += (long long)bytes;
  lods = g.lods;
  gridStep = g.gridStep;
  for (int a = 0; a < 3; a++) {
    glEnableVertexAttribArray(a);
    glVertexAttribPointer(a, 3, GL_FLOAT, GL_FALSE, sizeof(Vertex), reinterpret_cast<void*>(uintptr_t(a * 12)));
  }
  glEnableVertexAttribArray(3);
  glVertexAttribPointer(3, 1, GL_FLOAT, GL_FALSE, sizeof(Vertex), reinterpret_cast<void*>(uintptr_t(36)));
  glBindVertexArray(0);
  count = g.lods.empty() ? int(g.i.size()) : g.lods[0].first;  // the full detail (the coarser versions follow it)
}

void Mesh::free() {
  if (vao) glDeleteVertexArrays(1, &vao);
  if (vbo) glDeleteBuffers(1, &vbo);
  if (ibo) glDeleteBuffers(1, &ibo);
  vao = vbo = ibo = 0;
  count = 0;
  gpuBytes -= (long long)bytes;
  bytes = 0;
}

namespace {

// one vertex shader for single meshes and for instanced plants (INSTANCED: a matrix and colour each)
const char* VS = R"(
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec3 aColour;
layout(location = 3) in float aGlow;
#ifdef INSTANCED
uniform vec4 uTreeFalls[32];
uniform int uTreeCount;
layout(location = 4) in vec4 aM0;
layout(location = 5) in vec4 aM1;
layout(location = 6) in vec4 aM2;
layout(location = 7) in vec4 aM3;
layout(location = 8) in vec3 aTint;
#endif
uniform mat4 uViewProj;
uniform mat4 uModel;
uniform vec3 uEye;
out vec3 vNormal;
#ifdef INSTANCED
out vec3 vDetailPosition;
#endif
out vec3 vColour;
out vec3 vWorld;
uniform vec3 uOrigin;  // the mesh's own corner: what its scans are laid from, so they're sharp 80 km out
out vec3 vLocal;
out float vGlow;
void main() {
  vLocal = aPos - uOrigin;
#ifdef INSTANCED
  mat4 m = uModel * mat4(aM0, aM1, aM2, aM3);
  for (int i = 0; i < uTreeCount; ++i) {
    vec4 tree = uTreeFalls[i];
    vec2 delta = m[3].xz + uEye.xz - tree.xy;
    if (dot(delta,delta) > 0.0025) continue;
    vec3 axis = vec3(cos(tree.z),0.0,-sin(tree.z));
    float c = cos(tree.w), s = sin(tree.w);
    for (int j = 0; j < 3; ++j) {
      vec3 v = m[j].xyz;
      m[j].xyz = v*c + cross(axis,v)*s + axis*dot(axis,v)*(1.0-c);
    }
    break;
  }
  vDetailPosition = aPos;
  vColour = aColour * aTint;
#else
  mat4 m = uModel;
  vColour = aColour;
#endif
  vec4 w = m * vec4(aPos, 1.0);  // (relative to the camera: uModel has the camera taken out, Renderer::relative)
  vWorld = w.xyz + uEye;
  vNormal = mat3(m) * aNormal;
  vGlow = aGlow;
  gl_Position = uViewProj * w;
}
)";

const char* FS = R"(
in vec3 vNormal;
#ifdef INSTANCED
in vec3 vDetailPosition;
#endif
in vec3 vColour;
in vec3 vWorld;
in vec3 vLocal;
in float vGlow;  // 0, or 1 lit after dark; 1 to 2 a window's glass; 2 and up a skin and a height (skins.ts skinCode)
uniform int uSkins;  // 1 with the skins' scans loaded
uniform vec3 uSun;
uniform vec3 uSky;
uniform vec3 uEye;
uniform vec3 uFog;    // the fog: extinction at sea level, its scale height, the sea level
uniform vec3 uLight;  // the sun's strength, the ambient, and the night (0 day to 1 night)
uniform vec3 uSurface; // roughness, metallic fraction and close detail pattern
uniform vec2 uMat;    // the material: its opacity, and 1 if unlit (as three.js's MeshBasicMaterial: flames, smoke)
// what the surface is made of (src/world/materials.ts), laid on by world position as the web game's photo.ts
// and surfaces.ts do: a photograph (0 none, 1 from above, 2 from all sides), or else a surface detail
uniform int uPhoto;
uniform int uPhotoTone;   // 1: its brightness only (the grass), keeping the surface's own colour
uniform vec4 uPhotoK;     // 1/metres, wash, relief, gain
uniform sampler2D uPhotoColour;
uniform sampler2D uPhotoNormal;
uniform int uDetail;
uniform vec2 uDetailK;    // 1/metres, strength
uniform sampler2D uDetailMap;
// the water (world/waterLook.ts): 1 for the sea and the lakes; the time; the ground under it round the camera
uniform int uWater;
uniform float uTime;
uniform highp sampler2D uGround;
uniform vec4 uGroundK;
uniform highp sampler2D uLamps; // the street lamps round you (Renderer::setLamps)
uniform vec4 uLampsK; // its west and north edges, 1/width, and whether they're on
uniform vec4 uBeam;
uniform vec3 uForward;
uniform vec4 uFlood; // the castle's floodlights: the middle they stand round (x, z), the walls' foot, their strength
uniform vec4 uCutA;  // indoors, the room the ground isn't drawn in: its middle (x, z) and its long wall's way (x, z)
uniform vec4 uCutB;  // its half length and width, its floor, and 1 while it's cut (the ground's meshes only)
#ifdef ERYRI
// ERYRI's scans (world/photo.ts, the web game's): occlusion and roughness packed in the mask, weathering, and the
// cliff's rock on steep ground, its colour, relief and mask
uniform int uPacked;
uniform int uWeather;
uniform int uCliff;
uniform sampler2D uPhotoMask;
uniform sampler2D uCliffColour;
uniform sampler2D uCliffNormal;
uniform sampler2D uCliffMask;
#endif
out vec4 outColour;
// a map sampled from above, or blended across the three axes by which way the surface faces
vec4 laid(sampler2D m, vec3 p, vec3 w, int from) {
  if (from == 1) return texture(m, p.xz);
  return texture(m, p.zy) * w.x + texture(m, p.xz) * w.y + texture(m, p.xy) * w.z;
}
void main() {
  if (uCutB.w > 0.5) {
    vec2 d = vWorld.xz - uCutA.xy;
    if (abs(dot(d, uCutA.zw)) < uCutB.x && abs(dot(d, vec2(-uCutA.w, uCutA.z))) < uCutB.y && vWorld.y > uCutB.z) discard;
  }
  vec3 n = normalize(vNormal);
  if (!gl_FrontFacing) n = -n;  // (a two-sided surface seen from behind, lit as three.js lights it)
  vec3 base = vColour;
#ifdef INSTANCED
  if (uSurface.z > 7.5 && uSurface.z < 8.5) {
    outColour = vec4(pow(vColour,vec3(1.0/2.2)),uMat.x*contactOpacity(vDetailPosition.xz));
    return;
  }
  if (uSurface.z > 9.5) {
    // a lamp's glow (world/lampPools.ts), added to what's behind it: by how squarely its ball faces you here
    float square = dot(normalize(vNormal), normalize(uEye - vWorld));
    float out1 = sqrt(max(0.0, 1.0 - square * square));
    float haze = fogAmount(uFog.x, uFog.y, length(vWorld - uEye), uEye.y - uFog.z, vWorld.y - uFog.z);
    outColour = vec4(pow(vColour, vec3(1.0 / 2.2)), uMat.x * lampLight(out1) * (1.0 - haze));
    return;
  }
  float surfaceLight = uSurface.z > 0.5 ? closeDetail(vDetailPosition, uSurface.z) : 1.0;
  base *= surfaceLight;
#endif
  float dist = length(vWorld - uEye);
  float rough = max(uSurface.x, 0.20);  // (the roughness: three.js's 1 where nothing says)
  bool skinned = vGlow > 2.0, window = vGlow > 1.002 && vGlow < 2.0;
  float emission = min(vGlow, 1.0) * uLight.z;
  vec3 glowing = vec3(1.0, 0.72, 0.38) * 0.9;
  if (skinned) {
    emission = 0.0;
    float code = vGlow - 2.0, skin = floor(code / 128.0);
    if (uSkins == 1) {
      laySkin(vLocal, vNormal, skin, (code - skin * 128.0 - 0.5) * SKIN_UP_STEP + SKIN_UP_LOW, dist, base, n, rough);
      if (!gl_FrontFacing) n = -n;
    }
  } else if (window) {
    vec4 room = roomBehind(vLocal, normalize(vNormal), vWorld - uEye, vec4(vColour, (vGlow - 1.0) * 256.0 / 255.0));
    base = room.rgb * 0.62 + vec3(0.68,0.79,0.85) * fracture(vWorld);
    emission = uLight.z * room.a;
    glowing *= 0.25 + 1.6 * room.rgb;
  }
#ifdef LOOKS
  // Past the scan fade, keep the broad cliff/colour variation. No
  // high-frequency colour, normal or mask contribution survives there.
#ifdef ERYRI
  if (!skinned && uPhoto > 0 && dist >= 260.0) {
    if (uWeather == 1 || uCliff == 1) {
      float wear = sin(dot(vWorld, vec3(0.34, 0.51, 0.21)) + sin(vWorld.y * 1.9)) * cos(dot(vWorld, vec3(-0.16, 0.17, 0.43)));
      base *= 1.0 + 0.14 * wear;
      if (uCliff == 1) base = mix(base, vec3(0.17, 0.162, 0.15), smoothstep(0.0, 1.0, 1.0 - smoothstep(0.51, 0.91, abs(n.y) + 0.055 * wear)));
    }
  } else
#endif
  if (!skinned && uPhoto > 0 && dist < 260.0) {
    vec3 p = vWorld * uPhotoK.x;
    vec3 w = n * n;
    w *= w;
    w /= (w.x + w.y + w.z + 1e-5);
    float near = 1.0 - smoothstep(60.0, 260.0, dist);
    vec3 photo = laid(uPhotoColour, p, w, uPhoto).rgb;
    if (uPhotoTone == 1) photo = mix(photo, texture(uPhotoColour, mat2(1.28, 1.71, -1.71, 1.28) * p.xz).rgb, 0.28 * near);
    float b = dot(photo, vec3(0.299, 0.587, 0.114));
    vec3 tone = uPhotoTone == 1 ? vec3(b * uPhotoK.w * 1.1) * grassLight(base, photo, b, vWorld.xz, uTime, n.y) : mix(photo, vec3(b), uPhotoK.y) * uPhotoK.w;
#ifdef ERYRI
    // as photo.ts: broad changes of hue and exposure, the tone kept in range; the cliff's rock on steep ground;
    // the mask's occlusion darkening and its roughness
    float weathering = 0.0;
    if (uWeather == 1 || uCliff == 1) {
      weathering = sin(dot(vWorld, vec3(0.34, 0.51, 0.21)) + sin(vWorld.y * 1.9)) * cos(dot(vWorld, vec3(-0.16, 0.17, 0.43)));
      tone = clamp(tone, vec3(0.18), vec3(2.8));
      base *= mix(vec3(1.0), tone, near) * (1.0 + 0.14 * weathering);
    } else {
      base *= mix(vec3(1.0), tone, near);
    }
    vec3 n0 = n;
    float rock = 0.0;
    vec3 cliffP = vWorld / 4.6;
    vec2 rockW = w.xz / max(0.00001, w.x + w.z);
    vec2 cliffSurface = vec2(1.0);
    if (uCliff == 1) {
      rock = 1.0 - smoothstep(0.51, 0.91, abs(n0.y) + 0.055 * weathering);
      vec3 exposed = texture(uCliffColour, cliffP.zy).rgb * rockW.x + texture(uCliffColour, cliffP.xy).rgb * rockW.y;
      cliffSurface = texture(uCliffMask, cliffP.zy).rg * rockW.x + texture(uCliffMask, cliffP.xy).rg * rockW.y;
      rock = smoothstep(0.0, 1.0, rock + rock * (1.0 - rock) * (0.5 - cliffSurface.r) * near * 1.5);
      exposed = mix(vec3(0.17, 0.162, 0.15), exposed * mix(0.55, 1.0, cliffSurface.r), near);
      base = mix(base, exposed, rock);
    }
    vec2 mask = laid(uPhotoMask, p, w, uPhoto).rg;
    if (uCliff == 1) mask = mix(mask, cliffSurface, rock);
    if (uPacked == 1) base *= mix(1.0, 0.52 + 0.48 * mask.r, near);
    rough = uPacked == 1 ? mix(1.0, clamp(mask.g * 1.13, 0.36, 1.0), near) : mix(1.0, mask.g * 1.4, near);
#else
    base *= mix(vec3(1.0), tone, near);
#endif
    // the photo's relief, bending the light as the web game's normal map does
    float k = uPhotoK.z * near;
    if (uPhoto == 1) {
      vec3 t = texture(uPhotoNormal, p.xz).xyz * 2.0 - 1.0;
      n = normalize(vec3(n.x + t.x * k, n.y, n.z + t.y * k));
    } else {
      vec3 tx = texture(uPhotoNormal, p.zy).xyz * 2.0 - 1.0;
      vec3 ty = texture(uPhotoNormal, p.xz).xyz * 2.0 - 1.0;
      vec3 tz = texture(uPhotoNormal, p.xy).xyz * 2.0 - 1.0;
      vec3 nx = vec3(n.x, n.y + tx.y * k, n.z + tx.x * k);
      vec3 ny = vec3(n.x + ty.x * k, n.y, n.z + ty.y * k);
      vec3 nz = vec3(n.x + tz.x * k, n.y + tz.y * k, n.z);
      n = normalize(nx * w.x + ny * w.y + nz * w.z);
    }
#ifdef ERYRI
    if (uCliff == 1) {
      vec2 ax = texture(uCliffNormal, cliffP.zy).rg * 2.0 - 1.0;
      vec2 az = texture(uCliffNormal, cliffP.xy).rg * 2.0 - 1.0;
      vec3 relief = vec3(0.0, ax.y, ax.x) * rockW.x + vec3(az, 0.0) * rockW.y;
      n = normalize(mix(n, n0 + relief * near, rock));
    }
#endif
  } else if (!skinned && uDetail > 0 && dist < 220.0) {
    vec3 p = vWorld * uDetailK.x;
    vec3 w = n * n;
    w *= w;
    w /= (w.x + w.y + w.z + 1e-5);
    float d = laid(uDetailMap, p, w, uDetail).r;
    float far = 1.0 - smoothstep(40.0, 220.0, dist);  // (fades with distance, where it'd only show as a repeat)
    base *= mix(1.0, d * 2.0, uDetailK.y * far);
  }
#endif
  float sun = max(dot(n, uSun), 0.0) * uLight.x * 0.45;
  float skyLight = (0.5 + 0.5 * n.y) * uLight.y;
  vec3 direct = vec3(1.0, 0.96, 0.88);
  vec3 fill = uSky * skyLight * 0.9 + vec3(0.03);
#ifdef ERYRI
  direct = mix(vec3(1.0, 0.56, 0.32), direct, smoothstep(0.05, 0.43, uSun.y));
  // Soft ground bounce below the horizon keeps shaded eaves and cars legible.
  fill += vec3(0.103, 0.081, 0.060) * uLight.y * (0.5 - 0.5 * n.y);
#endif
  vec3 lit = base * (direct * sun + fill);
#ifdef ERYRI
  // the sun's highlight off the surface, by its roughness (GGX, Schlick's Fresnel on a dielectric's 4%): the wet
  // sheen on slate and tarmac, none on grass
  {
    vec3 v = normalize(uEye - vWorld);
    vec3 h = normalize(uSun + v);
    // Sky above, diffuse ground below. The horizon softens for rougher
    // finishes. Only glossy movers need this reflection approximation.
    if (uSurface.x < 0.72) {
      vec3 ray = reflect(-v, n);
      float blur = 0.03 + 0.52 * rough * rough;
      float sky = smoothstep(-blur, blur, ray.y);
      vec3 env = mix(vec3(0.10, 0.085, 0.07) * uLight.y, uSky * (1.0 - 0.40 * max(ray.y, 0.0)), sky);
      float grazing = pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 5.0);
      vec3 f0 = mix(vec3(0.04), base, uSurface.y);
      vec3 coat = mix(f0, vec3(1.0), grazing) * (1.0 - rough * rough);
      lit = lit * (1.0 - coat) * (1.0 - 0.65 * uSurface.y) + env * coat;
    }
    float a2 = rough * rough * rough * rough;
    float nh = max(dot(n, h), 0.0);
    float d = nh * nh * (a2 - 1.0) + 1.0;
    float fresnel = 0.04 + 0.96 * pow(1.0 - max(dot(h, v), 0.0), 5.0);
    lit += direct * (a2 / (3.14159 * d * d)) * fresnel * 0.25 * max(dot(n, uSun), 0.0) * uLight.x * 0.45;
  }
#endif
  if (window) {
    // the sky in the glass, and the street below the horizon
    vec3 v = normalize(uEye - vWorld), ray = reflect(-v, n);
    vec3 env = mix(vec3(0.16, 0.15, 0.135) * uLight.y, uSky * (1.0 - 0.35 * max(ray.y, 0.0)), smoothstep(-0.06, 0.06, ray.y));
    lit = mix(lit, env, 0.09 + 0.91 * pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 5.0));
  }
  // lit windows after dark
#ifdef INSTANCED
  if (uSurface.z > 8.5) {
    glowing = lensEmission(vDetailPosition, surfaceLight);
    emission = mix(0.22, 1.0, emission);
  }
#endif
  lit += emission * glowing;
  // Two dipped beams in car space. No shadow maps or additional geometry passes.
  if (uBeam.w > 0.0) {
    vec3 delta = vWorld - uBeam.xyz;
    float ahead = dot(delta.xz, uForward.xz);
    if (ahead > 1.8 && ahead < uBeam.w) {
      float depth = ahead - 1.8;
      float side = dot(delta.xz, vec2(-uForward.z, uForward.x));
      float rise = delta.y - 0.69 - ahead * uForward.y;
      float width = 0.65 + depth * 0.39;
      float cutoff = 0.12 - depth * 0.018;
      if (abs(side) < width + 0.68 && rise < cutoff + 0.12 && rise > -width) {
        vec2 pair = 1.0 - smoothstep(vec2(0.0), vec2(width), abs(vec2(side) + vec2(-0.65, 0.65)));
        float beam = (pair.x + pair.y) * (1.0 - smoothstep(cutoff - 0.18, cutoff + 0.12, rise));
        beam *= smoothstep(-width, -0.5 * width, rise) * (1.0 - smoothstep(36.0, uBeam.w, ahead));
        vec3 ray = vec3(depth*uForward.x, rise, depth*uForward.z);
        float facing = max(0.0, dot(normalize(n), -normalize(ray)));
        lit += base * vec3(1.0, 0.945, 0.835) * (beam * (0.32 + facing) * 2.8 / (1.0 + depth*depth*0.012));
      }
    }
  }
  if (uLampsK.w > 0.0) {
    // by the nearest street lamp: a pool of light on the ground, and a little up the walls and whoever's in it
    vec2 lamp = texture(uLamps, (vWorld.xz - uLampsK.xy) * uLampsK.z).rg;
    if (lamp.x > 0.0) {
      float up = vWorld.y - lamp.y;
      float k = lampLight(1.0 - lamp.x) * (1.0 - smoothstep(2.0, 6.0, up)) * smoothstep(-6.0, -3.0, up);
      lit += base * vec3(1.0, 0.72, 0.42) * (2.0 * k * max(0.0, 0.3 + 0.7 * normalize(n).y));
    }
  }
  if (uFlood.w > 0.0) {
    // floodlit, as Harlech castle is (world/world.ts masonry, the same sums): warm lamps at the foot of the walls, the
    // outer faces brightest low down, the tops and the courtyard dark
    vec3 fn = normalize(vNormal);
    float face = 1.0 - smoothstep(0.35, 0.9, abs(fn.y));
    vec2 out2 = vWorld.xz - uFlood.xy;
    float outward = smoothstep(-0.2, 0.6, dot(fn.xz, out2 / max(length(out2), 1.0)));
    float under = groundUnder(uGround, uGroundK, vWorld.xz);
    float rise = 0.12 + 0.88 * exp(-max(vWorld.y - (under > -9000.0 ? under : uFlood.z), 0.0) / 9.0);
    vec3 cell = floor(vWorld * vec3(1.6, 2.4, 1.6));
    float stone = 0.78 + 0.32 * fract(sin(dot(cell, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
    lit += base * vec3(1.0, 0.7, 0.4) * (0.95 * uFlood.w * face * outward * rise * stone);
  }
  if (uWater == 1) lit = waterShade(vColour, vWorld, uEye, uSun, uSky, uLight.x, uLight.y, uTime, vWorld.y - groundUnder(uGround, uGroundK, vWorld.xz));
  if (uMat.y > 0.5) lit = vColour;
  // haze and fog as the air makes them (world/fog.ts): thicker low down, exponential with distance
  float fog = fogAmount(uFog.x, uFog.y, dist, uEye.y - uFog.z, vWorld.y - uFog.z);
  vec3 c = mix(lit, uSky, fog);
  outColour = vec4(pow(c, vec3(1.0 / 2.2)), uMat.x);
}
)";

// The sky is one far-plane triangle. Opaque scenery has filled the depth
// buffer before this pass, so the fragment work stays in the open sky.
const char* SKY_VS = R"(
uniform mat4 uInverse;
out vec3 ray;
void main() {
  vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  ray = (uInverse * vec4(p, 0.0, 1.0)).xyz;
  gl_Position = vec4(p, 1.0, 1.0);
}
)";

const char* SKY_FS = R"(
in vec3 ray;
out vec4 outColour;
uniform vec3 uHorizon;
uniform vec3 uSolar;
uniform vec4 uAir; // night, cover, low mist, lightning
uniform vec2 uWind;
uniform sampler2D uCloud;
void main() {
  vec3 d = normalize(ray);
  float y = max(d.y, 0.0);
  float day = 1.0 - uAir.x;
  float overcast = smoothstep(0.0, 0.75, uAir.y);
  float toward = max(0.0, dot(d, uSolar));
  float sunset = day * (1.0 - smoothstep(0.02, 0.42, uSolar.y));
  vec3 top = mix(vec3(0.047, 0.186, 0.44), vec3(0.205, 0.25, 0.31), overcast);
  top = mix(vec3(0.0012, 0.0026, 0.009), top, day);
  vec3 sky = mix(uHorizon, top, 1.0 - exp(-3.6 * y));
  sky += vec3(0.76, 0.28, 0.07) * sunset * (0.15 + toward * toward) * exp(-6.0 * y) * (1.0 - overcast);

  // Two scales of wind-sheared cloud. A second sample towards the light
  // gives the sun-facing edges a bright lining and the undersides depth.
  vec2 uv = d.xz * (0.31 / (y + 0.085)) + uWind;
  float body = texture(uCloud, uv).r;
  float fine = texture(uCloud, uv * 2.76 + uWind * 0.5).r;
  float density = body * 0.78 + fine * 0.22;
  float edge = 0.59 - uAir.y * 0.46;
  // Integrate a second, higher slice along the view ray. Thin fringes
  // transmit sunlight while the denser core shades the lower deck.
  float upper = texture(uCloud, uv - d.xz * 0.023 + uWind * 0.14).r;
  float depth = max(0.0, density - edge + 0.035) + 0.58 * max(0.0, upper - edge);
  float cloud = 1.0 - exp(-15.0 * depth);
  float light = clamp(0.54 + 3.1 * (body - texture(uCloud, uv + uSolar.xz * 0.014).r)
                      - 1.45 * (density - edge) + uSolar.y * 0.36, 0.0, 1.0);
  vec3 cloudColour = mix(vec3(0.24, 0.31, 0.40), vec3(1.02, 1.0, 0.974), light);
  cloudColour *= (1.0 - 0.46 * overcast) * (1.0 - 0.36 * smoothstep(0.04, 0.38, depth));
  float rim = 4.0 * cloud * (1.0 - cloud);
  cloudColour += vec3(1.0, 0.91, 0.75) * rim * pow(toward, 14.0) * (1.0 - overcast);
  cloudColour = mix(cloudColour, cloudColour * vec3(1.21, 0.69, 0.48), sunset);
  cloudColour = mix(vec3(0.007, 0.011, 0.024) * (0.5 + light), cloudColour, day);
  sky = mix(sky, cloudColour, cloud * smoothstep(0.0, 0.16, y));

  float angle = length(d - uSolar);
  float disc = 1.0 - smoothstep(0.0037, 0.0058, angle);
  vec3 sunTint = mix(vec3(1.0, 0.95, 0.83), vec3(1.0, 0.53, 0.2), sunset);
  sky += sunTint * (disc * 3.0 + 0.66 * exp(-angle * 15.0) + 0.16 * pow(toward, 6.0))
         * day * (1.0 - cloud * 0.97) * (1.0 - overcast);
  sky = mix(uHorizon, sky, smoothstep(0.0, 0.065, y) * (1.0 - uAir.z));
  outColour = vec4(pow(max(sky * uAir.w, vec3(0.0)), vec3(1.0 / 2.2)), 1.0);
}
)";

// One repeatable 256 KiB tile, generated once. Filtered mip levels keep
// the clouds stable near the horizon without tracing through a volume.
std::vector<uint8_t> cloudTile() {
  constexpr int size = 512;
  std::vector<uint8_t> pixels(size * size);
  auto value = [](int x, int z, int period) {
    uint32_t h = uint32_t(x % period) * 0x9e3779b9u ^ uint32_t(z % period) * 0x85ebca6bu ^ uint32_t(period);
    h = (h ^ (h >> 16)) * 0x7feb352du;
    h = (h ^ (h >> 15)) * 0x846ca68bu;
    return float((h ^ (h >> 16)) & 65535u) / 65535.f;
  };
  for (int z = 0; z < size; ++z) for (int x = 0; x < size; ++x) {
    float sum = 0, total = 0, weight = 1;
    for (int n = 4; n <= 256; n *= 2) {
      const float a = float(x * n) / size, b = float(z * n) / size;
      const int i = int(a), j = int(b);
      const float u = glm::smoothstep(0.f, 1.f, a - i), v = glm::smoothstep(0.f, 1.f, b - j);
      sum += weight * glm::mix(glm::mix(value(i, j, n), value(i + 1, j, n), u),
                               glm::mix(value(i, j + 1, n), value(i + 1, j + 1, n), u), v);
      total += weight;
      weight *= 0.65f;
    }
    pixels[z * size + x] = uint8_t(255 * sum / total);
  }
  return pixels;
}

unsigned compile(unsigned kind, const char* src, bool instanced = false, bool eryri = false) {
  unsigned s = glCreateShader(kind);
  const char* parts[3] = {shaderHeader(instanced), eryri ? "#define ERYRI 1\n" : "", src};
  glShaderSource(s, 3, parts, nullptr);
  glCompileShader(s);
  int ok = 0;
  glGetShaderiv(s, GL_COMPILE_STATUS, &ok);
  if (!ok) {
    char log[1024];
    glGetShaderInfoLog(s, sizeof log, nullptr, log);
    throw std::runtime_error(std::string("shader: ") + log);
  }
  return s;
}

}  // namespace

Renderer::~Renderer() {
  for (const Program* p : {&plain_, &instanced_, &plainE_, &instancedE_})
    if (p->id) glDeleteProgram(p->id);
  if (skyProgram_) glDeleteProgram(skyProgram_);
  if (skyVao_) glDeleteVertexArrays(1, &skyVao_);
  if (cloud_) glDeleteTextures(1, &cloud_);
  if (ground_) glDeleteTextures(1, &ground_);
  if (lampMap_) glDeleteTextures(1, &lampMap_);
}

Renderer::Renderer(const std::string& fogGlsl, const std::string& waterGlsl) : fs_(fogGlsl + waterGlsl + FS) {
  plain_ = make(false, false);
  instanced_ = make(true, false);
  plainP_ = &plain_;
  instancedP_ = &instanced_;
}

Renderer::Program Renderer::make(bool instanced, bool eryri) const {
  {
    Program p;
    p.id = glCreateProgram();
    glAttachShader(p.id, compile(GL_VERTEX_SHADER, VS, instanced, eryri));
    glAttachShader(p.id, compile(GL_FRAGMENT_SHADER, fs_.c_str(), instanced, eryri));
    glLinkProgram(p.id);
    int ok = 0;
    glGetProgramiv(p.id, GL_LINK_STATUS, &ok);
    if (!ok) throw std::runtime_error("shader program didn't link");
    p.viewProj = glGetUniformLocation(p.id, "uViewProj");
    p.model = glGetUniformLocation(p.id, "uModel");
    p.sun = glGetUniformLocation(p.id, "uSun");
    p.sky = glGetUniformLocation(p.id, "uSky");
    p.eye = glGetUniformLocation(p.id, "uEye");
    p.fog = glGetUniformLocation(p.id, "uFog");
    p.light = glGetUniformLocation(p.id, "uLight");
    p.surface = glGetUniformLocation(p.id, "uSurface");
    p.mat = glGetUniformLocation(p.id, "uMat");
    p.photo = glGetUniformLocation(p.id, "uPhoto");
    p.photoTone = glGetUniformLocation(p.id, "uPhotoTone");
    p.photoK = glGetUniformLocation(p.id, "uPhotoK");
    p.detail = glGetUniformLocation(p.id, "uDetail");
    p.detailK = glGetUniformLocation(p.id, "uDetailK");
    p.water = glGetUniformLocation(p.id, "uWater");
    p.time = glGetUniformLocation(p.id, "uTime");
    p.groundK = glGetUniformLocation(p.id, "uGroundK");
    p.cutA = glGetUniformLocation(p.id, "uCutA");
    p.cutB = glGetUniformLocation(p.id, "uCutB");
    p.trees = glGetUniformLocation(p.id, "uTreeFalls[0]");
    p.treeCount = glGetUniformLocation(p.id, "uTreeCount");
    p.paneHits = glGetUniformLocation(p.id, "uPaneHits[0]");
    p.beam = glGetUniformLocation(p.id, "uBeam");
    p.forward = glGetUniformLocation(p.id, "uForward");
    p.flood = glGetUniformLocation(p.id, "uFlood");
    p.lampsK = glGetUniformLocation(p.id, "uLampsK");
    glUseProgram(p.id);
    glUniform2f(p.mat, 1.0f, 0.0f);  // opaque and lit, unless a draw says otherwise
    // the look's textures on their own units (the colour 1, the relief 2, the detail 3); plain to begin with
    glUniform1i(glGetUniformLocation(p.id, "uPhotoColour"), 1);
    glUniform1i(glGetUniformLocation(p.id, "uPhotoNormal"), 2);
    glUniform1i(glGetUniformLocation(p.id, "uDetailMap"), 3);
    glUniform1i(glGetUniformLocation(p.id, "uGround"), 4);
    glUniform1i(glGetUniformLocation(p.id, "uLamps"), 11);
    glUniform1i(p.water, 0);
    // the skins (looks.h): their arrays on units 9 and 10, whether or not there are any
    p.origin = glGetUniformLocation(p.id, "uOrigin");
    p.skins = glGetUniformLocation(p.id, "uSkins");
    p.skinMean = glGetUniformLocation(p.id, "skinMean");
    p.skinDepth = glGetUniformLocation(p.id, "skinDepth");
    glUniform1i(glGetUniformLocation(p.id, "skinColour"), 9);
    glUniform1i(glGetUniformLocation(p.id, "skinSurface"), 10);
    glUniform1i(p.photo, 0);
    glUniform1i(p.detail, 0);
    // ERYRI's: the mask 5, the cliff's colour 6, relief 7 and mask 8 (none of them in Classic's programs: -1)
    p.packed = glGetUniformLocation(p.id, "uPacked");
    p.weather = glGetUniformLocation(p.id, "uWeather");
    p.cliff = glGetUniformLocation(p.id, "uCliff");
    if (eryri) {
      glUniform1i(glGetUniformLocation(p.id, "uPhotoMask"), 5);
      glUniform1i(glGetUniformLocation(p.id, "uCliffColour"), 6);
      glUniform1i(glGetUniformLocation(p.id, "uCliffNormal"), 7);
      glUniform1i(glGetUniformLocation(p.id, "uCliffMask"), 8);
      glUniform1i(p.packed, 0);
      glUniform1i(p.weather, 0);
      glUniform1i(p.cliff, 0);
    }
    return p;
  }
}

void Renderer::makeSky() {
  skyProgram_ = glCreateProgram();
  const unsigned vs = compile(GL_VERTEX_SHADER, SKY_VS), fs = compile(GL_FRAGMENT_SHADER, SKY_FS);
  glAttachShader(skyProgram_, vs);
  glAttachShader(skyProgram_, fs);
  glDeleteShader(vs);
  glDeleteShader(fs);
  glLinkProgram(skyProgram_);
  int ok = 0;
  glGetProgramiv(skyProgram_, GL_LINK_STATUS, &ok);
  if (!ok) throw std::runtime_error("sky program didn't link");
  glGenVertexArrays(1, &skyVao_);
  glGenTextures(1, &cloud_);
  glActiveTexture(GL_TEXTURE0);
  glBindTexture(GL_TEXTURE_2D, cloud_);
  glTexImage2D(GL_TEXTURE_2D, 0, GL_R8, 512, 512, 0, GL_RED, GL_UNSIGNED_BYTE, cloudTile().data());
  glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR_MIPMAP_LINEAR);
  glGenerateMipmap(GL_TEXTURE_2D);
}

void Renderer::drawSky() {
  if (plainP_ != &plainE_) return;
  glUseProgram(skyProgram_);
  bound_ = nullptr;
  const auto loc = [&](const char* name) { return glGetUniformLocation(skyProgram_, name); };
  const glm::mat4 inverse = glm::inverse(frame_.viewProjRel);
  glUniformMatrix4fv(loc("uInverse"), 1, GL_FALSE, glm::value_ptr(inverse));
  glUniform3fv(loc("uHorizon"), 1, glm::value_ptr(frame_.sky));
  glUniform3fv(loc("uSolar"), 1, glm::value_ptr(frame_.solar));
  glUniform4f(loc("uAir"), frame_.night, frame_.cover, frame_.mist, frame_.flash);
  glUniform2f(loc("uWind"), frame_.time * 0.0017f, frame_.time * 0.00064f);
  glActiveTexture(GL_TEXTURE0);
  glBindTexture(GL_TEXTURE_2D, cloud_);
  glUniform1i(loc("uCloud"), 0);
  glBindVertexArray(skyVao_);
  glDepthFunc(GL_LEQUAL);
  glDepthMask(GL_FALSE);
  glDrawArrays(GL_TRIANGLES, 0, 3);
  glDepthMask(GL_TRUE);
  glDepthFunc(GL_LESS);
  ++draws;
  ++triangles;
}

bool Renderer::useEryri(bool on, std::string& why) {
  if (on && !eryriReady_) {
    // (compiled the first time it's chosen: Classic never builds them; one that won't compile is ERYRI failing)
    try {
      plainE_ = make(false, true);
      instancedE_ = make(true, true);
      makeSky();
      eryriReady_ = true;
    } catch (const std::exception& e) {
      why = e.what();
      on = false;
    }
  }
  plainP_ = on ? &plainE_ : &plain_;
  instancedP_ = on ? &instancedE_ : &instanced_;
  plainModelSet_ = false;
  plainLook_ = -2;  // (the look's set again on the next draw, in the program now drawing)
  cutting_ = -1;    // (and the room's cut told to it)
  return on;
}

void Renderer::setLooks(const Looks* looks) { looks_ = looks; }

void Renderer::look(const Program& p, int k) {
  // what a draw's surface is made of: its photo or detail and their textures (plain: neither)
  const SurfaceLook* l = looks_ && k >= 0 ? &looks_->at(k) : nullptr;
  glUniform1i(p.photo, l ? l->photo : 0);
  glUniform1i(p.detail, l ? l->detail : 0);
  glUniform1i(p.water, l && l->water ? 1 : 0);
  if (!l) {
    if (p.packed >= 0) glUniform1i(p.cliff, 0);
    return;
  }
  if (p.packed >= 0) {
    glUniform1i(p.packed, l->packed ? 1 : 0);
    glUniform1i(p.weather, l->weathering ? 1 : 0);
    glUniform1i(p.cliff, l->cliffColour ? 1 : 0);
  }
  if (l->photo) {
    glUniform1i(p.photoTone, l->brightness ? 1 : 0);
    glUniform4f(p.photoK, l->photoScale, l->wash, l->relief, l->gain);
    glActiveTexture(GL_TEXTURE1);
    glBindTexture(GL_TEXTURE_2D, l->colour);
    glActiveTexture(GL_TEXTURE2);
    glBindTexture(GL_TEXTURE_2D, l->normal);
    if (p.packed >= 0) {
      glActiveTexture(GL_TEXTURE5);
      glBindTexture(GL_TEXTURE_2D, l->mask);
      if (l->cliffColour) {
        glActiveTexture(GL_TEXTURE6);
        glBindTexture(GL_TEXTURE_2D, l->cliffColour);
        glActiveTexture(GL_TEXTURE7);
        glBindTexture(GL_TEXTURE_2D, l->cliffNormal);
        glActiveTexture(GL_TEXTURE8);
        glBindTexture(GL_TEXTURE_2D, l->cliffMask);
      }
    }
  } else if (l->detail) {
    glUniform2f(p.detailK, l->detailScale, l->strength);
    glActiveTexture(GL_TEXTURE3);
    glBindTexture(GL_TEXTURE_2D, l->detailMap);
  }
  glActiveTexture(GL_TEXTURE0);
}

glm::mat4 Renderer::relative(const glm::mat4& model) const {
  glm::dmat4 d(model);
  d[3][0] -= double(frame_.eye.x);
  d[3][1] -= double(frame_.eye.y);
  d[3][2] -= double(frame_.eye.z);
  return glm::mat4(d);
}

void Renderer::bind(const Program& p) {
  if (bound_ == &p) return;
  glUseProgram(p.id);
  bound_ = &p;
}

void Renderer::use(const Program& p) {
  bind(p);
  glUniformMatrix4fv(p.viewProj, 1, GL_FALSE, glm::value_ptr(frame_.viewProjRel));
  glUniform3f(p.surface, 1, 0, 0);
  glUniform3fv(p.sun, 1, glm::value_ptr(frame_.sunDir));
  glUniform3fv(p.sky, 1, glm::value_ptr(frame_.sky));
  glUniform3fv(p.eye, 1, glm::value_ptr(frame_.eye));
  glUniform3f(p.fog, frame_.fogBeta, frame_.fogHeight, frame_.seaLevel);
  glUniform3f(p.light, frame_.sun, frame_.ambient, frame_.night);
  glUniform1f(p.time, frame_.time);
  glUniform4fv(p.groundK, 1, groundK_);
  // (indoors, what's drawn as copies is the room and who's in it: the street's lamps don't reach in)
  if (p.trees >= 0 && !frame_.treeFalls.empty()) glUniform4fv(p.trees, GLsizei(frame_.treeFalls.size()/4), frame_.treeFalls.data());
  if (frame_.paneHits.empty()) glUniform4f(p.paneHits, 0, 0, 0, 0);
  else glUniform4fv(p.paneHits, GLsizei(frame_.paneHits.size()/4), frame_.paneHits.data());
  glUniform4fv(p.beam, 1, glm::value_ptr(frame_.lamps ? frame_.beam : glm::vec4(0)));
  glUniform3fv(p.forward, 1, glm::value_ptr(frame_.forward));
  glUniform4f(p.lampsK, lampsK_[0], lampsK_[1], lampsK_[2], frame_.lamps && lampMap_ && !(cutOn_ && &p == instancedP_) ? 1.f : 0.f);
  glActiveTexture(GL_TEXTURE11);
  glBindTexture(GL_TEXTURE_2D, lampMap_);
  glActiveTexture(GL_TEXTURE4);
  glBindTexture(GL_TEXTURE_2D, ground_);
  const Skins* skins = looks_ ? looks_->skins() : nullptr;
  const bool on = skins && skins->colour;
  glUniform1i(p.skins, on ? 1 : 0);
  if (on) {
    glUniform4fv(p.skinMean, GLsizei(skins->mean.size() / 4), skins->mean.data());
    glUniform2fv(p.skinDepth, GLsizei(skins->depth.size() / 2), skins->depth.data());
    glActiveTexture(GL_TEXTURE9);
    glBindTexture(GL_TEXTURE_2D_ARRAY, skins->colour);
    glActiveTexture(GL_TEXTURE10);
    glBindTexture(GL_TEXTURE_2D_ARRAY, skins->surface);
  }
  glActiveTexture(GL_TEXTURE0);
}

void Renderer::setGround(const std::vector<float>& heights, int size, float x0, float z0, float step) {
  if (!ground_) glGenTextures(1, &ground_);
  glActiveTexture(GL_TEXTURE4);
  glBindTexture(GL_TEXTURE_2D, ground_);
  // (one float a texel, read with texelFetch and blended in the shader: no float filtering needed)
  glTexImage2D(GL_TEXTURE_2D, 0, GL_R32F, size, size, 0, GL_RED, GL_FLOAT, heights.data());
  glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_NEAREST);
  glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_NEAREST);
  glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE);
  glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE);
  glActiveTexture(GL_TEXTURE0);
  groundK_[0] = x0;
  groundK_[1] = z0;
  groundK_[2] = 1.0f / step;
  groundK_[3] = float(size);
}

/** How far out (metres) a street lamp lights the ground (world/lampPools.ts POOL_RADIUS). */
static constexpr float LAMP_REACH = 8;

void Renderer::setLamps(const std::vector<float>& matrices, float x, float z) {
  if (lampMap_ && matrices == lamps_) return;
  lamps_ = matrices;
  // how near each spot is to its nearest lamp (1 at its foot, 0 at LAMP_REACH and past it) and that lamp's foot
  constexpr int N = 512;
  constexpr float STEP = 1.75f;
  const float x0 = std::floor(x / STEP) * STEP - N / 2 * STEP, z0 = std::floor(z / STEP) * STEP - N / 2 * STEP;
  auto& spots = lampPixels_;
  spots.assign(size_t(N) * N * 2, 0.f);
  const int reach = int(std::ceil(LAMP_REACH / STEP)) + 1;
  for (size_t k = 0; k + 16 <= matrices.size(); k += 16) {
    const float lx = matrices[k + 12], foot = matrices[k + 13], lz = matrices[k + 14];
    const int ci = int((lx - x0) / STEP), cj = int((lz - z0) / STEP);
    if (ci < reach || cj < reach || ci >= N - reach || cj >= N - reach) continue;
    for (int j = cj - reach; j <= cj + reach; j++)
      for (int i = ci - reach; i <= ci + reach; i++) {
        float* s = &spots[(size_t(j) * N + size_t(i)) * 2];
        const float near = 1 - std::hypot(x0 + (i + 0.5f) * STEP - lx, z0 + (j + 0.5f) * STEP - lz) / LAMP_REACH;
        if (near > s[0] || (s[0] <= 0 && s[1] == 0)) s[0] = std::max(near, 0.f), s[1] = foot;
      }
  }
  const bool create = !lampMap_;
  if (create) glGenTextures(1, &lampMap_);
  glActiveTexture(GL_TEXTURE11);
  glBindTexture(GL_TEXTURE_2D, lampMap_);
  if (create) {
    glTexImage2D(GL_TEXTURE_2D, 0, GL_RG16F, N, N, 0, GL_RG, GL_FLOAT, spots.data());
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE);
  } else glTexSubImage2D(GL_TEXTURE_2D, 0, 0, 0, N, N, GL_RG, GL_FLOAT, spots.data());
  glActiveTexture(GL_TEXTURE0);
  lampsK_[0] = x0;
  lampsK_[1] = z0;
  lampsK_[2] = 1 / (N * STEP);
}

void Renderer::begin(const Frame& f, int width, int height) {
  draws = 0;
  triangles = 0;
  frame_ = f;
  glViewport(0, 0, width, height);
  // the sky: in linear, written through the same gamma as everything else
  const glm::vec3 s = glm::pow(f.sky, glm::vec3(1 / 2.2f));
  glClearColor(s.r, s.g, s.b, 1);
  glClear(GL_COLOR_BUFFER_BIT | GL_DEPTH_BUFFER_BIT);
  glEnable(GL_DEPTH_TEST);
  glEnable(GL_CULL_FACE);
  glCullFace(GL_BACK);
  glFrontFace(GL_CCW);
  // HUD and post-processing use their own programs. Frame uniforms are
  // persistent per program, including across instanced and plain draws.
  bound_ = nullptr;
  plainModelSet_ = false;
  instanceLook_ = -2;
  surface_ = glm::vec3(1, 0, 0);
  use(*instancedP_);
  use(*plainP_);
  look(*plainP_, -1);
  const glm::mat4 rows = glm::transpose(f.viewProjRel);
  for (int axis = 0; axis < 3; ++axis) {
    planes_[axis * 2] = rows[3] + rows[axis];
    planes_[axis * 2 + 1] = rows[3] - rows[axis];
  }
  plainLook_ = -1;
}

void Renderer::setCut(bool indoors, const float box[7]) {
  cutOn_ = indoors;
  if (indoors) std::copy(box, box + 7, cut_);
  if (indoors) cutting_ = -1;  // a different room may have a different cut
}

void Renderer::cutGround(bool ground) {
  const int want = cutOn_ && ground ? 1 : 0;
  if (want == cutting_) return;
  cutting_ = want;
  for (const Program* p : {plainP_, instancedP_}) {
    if (!p->id) continue;  // (ERYRI's, before it's first chosen)
    if (p->cutB < 0) continue;
    glUseProgram(p->id);
    glUniform4f(p->cutA, cut_[0], cut_[1], cut_[2], cut_[3]);
    glUniform4f(p->cutB, cut_[4], cut_[5], cut_[6], float(want));
  }
  glUseProgram(bound_->id);
}

void Renderer::setFlood(float x, float z, float foot, float strength) {
  if (strength == flood_ && strength == 0) return;
  flood_ = strength;
  if (!plainP_->id || plainP_->flood < 0) return;
  glUseProgram(plainP_->id);
  glUniform4f(plainP_->flood, x, z, foot, strength);
  glUseProgram(bound_->id);
}

void Renderer::draw(const Mesh& m, const glm::mat4& model, bool offset, int lod, int lk) {
  if (!m.ready()) return;
  bind(*plainP_);
  if (lk != plainLook_) {
    instanceLook_ = -2;
    look(*plainP_, lk);
    plainLook_ = lk;
  }
  if (offset) {
    glEnable(GL_POLYGON_OFFSET_FILL);
    glPolygonOffset(4, 4);
  }
  if (m.twoSided) glDisable(GL_CULL_FACE);
  // Consecutive world chunks share a transform. Their mesh origins still differ.
  if (!plainModelSet_ || model != lastPlainModel_) {
    const glm::mat4 rel = relative(model);
    glUniformMatrix4fv(plainP_->model, 1, GL_FALSE, glm::value_ptr(rel));
    lastPlainModel_ = model;
    plainModelSet_ = true;
  }
  glUniform3fv(plainP_->origin, 1, glm::value_ptr(m.lo));
  glBindVertexArray(m.vao);
  const bool coarse = lod > 0 && lod <= int(m.lods.size());
  const int n = coarse ? m.lods[size_t(lod - 1)].second : m.count;
  glDrawElements(GL_TRIANGLES, n, GL_UNSIGNED_INT, reinterpret_cast<void*>(uintptr_t(coarse ? m.lods[size_t(lod - 1)].first : 0) * 4));
  draws++;
  triangles += n / 3;
  if (offset) glDisable(GL_POLYGON_OFFSET_FILL);
  if (m.twoSided) glEnable(GL_CULL_FACE);
}

void Instanced::upload(const Mesh& s, const std::vector<float>& matrices, const std::vector<float>& colours) {
  free();
  // as many as there are both a matrix and a colour for; nothing at all if the shape isn't there
  count = int(std::min(colours.size() / 3, matrices.size() / 16));
  if (!count || !s.ready()) {
    count = 0;
    return;
  }
  shape = s;
  lo = glm::vec3(1e9f);
  hi = glm::vec3(-1e9f);
  for (int k = 0; k < count; k++) {
    const glm::vec3 at(matrices[k * 16 + 12], matrices[k * 16 + 13], matrices[k * 16 + 14]);
    lo = glm::min(lo, at - glm::vec3(10, 0, 10));
    hi = glm::max(hi, at + glm::vec3(10, 30, 10));
  }
  // per instance: 16 floats of matrix then 3 of colour
  std::vector<float> data(size_t(count) * 19);
  for (int k = 0; k < count; k++) {
    std::copy(&matrices[k * 16], &matrices[k * 16] + 16, &data[size_t(k) * 19]);
    std::copy(&colours[k * 3], &colours[k * 3] + 3, &data[size_t(k) * 19 + 16]);
  }
  glGenVertexArrays(1, &vao);
  glBindVertexArray(vao);
  glBindBuffer(GL_ARRAY_BUFFER, shape.vbo);
  for (int a = 0; a < 3; a++) {
    glEnableVertexAttribArray(a);
    glVertexAttribPointer(a, 3, GL_FLOAT, GL_FALSE, sizeof(Vertex), reinterpret_cast<void*>(uintptr_t(a * 12)));
  }
  glEnableVertexAttribArray(3);
  glVertexAttribPointer(3, 1, GL_FLOAT, GL_FALSE, sizeof(Vertex), reinterpret_cast<void*>(uintptr_t(36)));
  glBindBuffer(GL_ELEMENT_ARRAY_BUFFER, shape.ibo);
  glGenBuffers(1, &instances);
  glBindBuffer(GL_ARRAY_BUFFER, instances);
  glBufferData(GL_ARRAY_BUFFER, GLsizeiptr(data.size() * sizeof(float)), data.data(), GL_STATIC_DRAW);
  bytes = data.size() * sizeof(float);
  gpuBytes += (long long)bytes;
  for (int c = 0; c < 5; c++) {
    glEnableVertexAttribArray(4 + c);
    glVertexAttribPointer(4 + c, c < 4 ? 4 : 3, GL_FLOAT, GL_FALSE, 19 * sizeof(float), reinterpret_cast<void*>(uintptr_t(c * 16)));
    glVertexAttribDivisor(4 + c, 1);
  }
  glBindVertexArray(0);
}

void Instanced::update(const Mesh& s, const std::vector<float>& matrices, const std::vector<float>& colours) {
  if (!vao) return upload(s, matrices, colours);
  count = int(std::min(colours.size() / 3, matrices.size() / 16));
  std::vector<float> data(size_t(count) * 19);
  for (int k = 0; k < count; k++) {
    std::copy(&matrices[k * 16], &matrices[k * 16] + 16, &data[size_t(k) * 19]);
    std::copy(&colours[k * 3], &colours[k * 3] + 3, &data[size_t(k) * 19 + 16]);
  }
  glBindBuffer(GL_ARRAY_BUFFER, instances);
  glBufferData(GL_ARRAY_BUFFER, GLsizeiptr(data.size() * sizeof(float)), data.data(), GL_STREAM_DRAW);
  gpuBytes += (long long)(data.size() * sizeof(float)) - (long long)bytes;
  bytes = data.size() * sizeof(float);
}

void Instanced::free() {
  if (instances) glDeleteBuffers(1, &instances);
  if (vao) glDeleteVertexArrays(1, &vao);
  instances = vao = 0;
  count = 0;
  gpuBytes -= (long long)bytes;
  bytes = 0;
}

void Renderer::draw(const Instanced& m, const glm::mat4& model, float alpha, bool unlit, int lk, bool trees) {
  if (!m.count || alpha <= 0) return;
  bind(*instancedP_);
  int count = 0;
  if (trees) while (count < 32 && count*4+3 < int(frame_.treeFalls.size()) && frame_.treeFalls[count*4+3] > 0) ++count;
  glUniform1i(instancedP_->treeCount, count);
  if (instancedP_->surface >= 0 && surface_ != m.shape.surface) {
    surface_ = m.shape.surface;
    glUniform3fv(instancedP_->surface, 1, glm::value_ptr(surface_));
  }
  if (lk != instanceLook_) {
    look(*instancedP_, lk);
    instanceLook_ = lk;
    plainLook_ = -2;
  }
  const glm::mat4 rel = relative(model);
  glUniformMatrix4fv(instancedP_->model, 1, GL_FALSE, glm::value_ptr(rel));
  glUniform3fv(instancedP_->origin, 1, glm::value_ptr(m.shape.lo));
  const bool see = alpha < 1;
  if (see || unlit) glUniform2f(instancedP_->mat, alpha, unlit ? 1.0f : 0.0f);
  if (see) {
    // see-through (drawn after everything solid): blended, and not hiding what's behind it
    glEnable(GL_BLEND);
    glBlendFunc(GL_SRC_ALPHA, m.shape.surface.z > 9.5f ? GL_ONE : GL_ONE_MINUS_SRC_ALPHA);  // (lamplight adds)
    glDepthMask(GL_FALSE);
  }
  glBindVertexArray(m.vao);
  if (m.shape.twoSided) glDisable(GL_CULL_FACE);  // (seen from either face, as three.js's DoubleSide)
  glDrawElementsInstanced(GL_TRIANGLES, m.shape.count, GL_UNSIGNED_INT, nullptr, m.count);
  if (m.shape.twoSided) glEnable(GL_CULL_FACE);
  draws++;
  triangles += long(m.shape.count / 3) * m.count;
  glBindVertexArray(0);
  if (see) {
    glDepthMask(GL_TRUE);
    glDisable(GL_BLEND);
  }
  if (see || unlit) glUniform2f(instancedP_->mat, 1.0f, 0.0f);
}

bool Renderer::visible(const glm::vec3& lo, const glm::vec3& hi, float range) const {
  const glm::vec3 c = (lo + hi) * 0.5f;
  const float r = glm::length(hi - lo) * 0.5f;
  if (glm::length(glm::vec2(c.x - frame_.eye.x, c.z - frame_.eye.z)) - r > range) return false;
  // The corner furthest inside each plane is enough to reject the box.
  // Work relative to the camera, as the vertex shader does.
  const glm::vec3 a = lo - frame_.eye, b = hi - frame_.eye;
  for (const auto& p : planes_) {
    const float d = p.w + p.x * (p.x >= 0 ? b.x : a.x)
                        + p.y * (p.y >= 0 ? b.y : a.y)
                        + p.z * (p.z >= 0 ? b.z : a.z);
    if (d < -0.001f) return false;
  }
  return true;
}
