#include "postfx.h"

#include "gl.h"

namespace {

const char* VS = R"(layout(location = 0) in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
)";

const char* FS = R"(in vec2 vUv;
uniform sampler2D uScene;
uniform mat3 uMatrix;
uniform vec3 uOffset;
uniform vec2 uSharpen;
uniform vec2 uTexel;  // one pixel, in texture units, times the blur radius
out vec4 outColour;
void main() {
  vec3 c = texture(uScene, vUv).rgb;
  if (uTexel.x > 0.0) {
    // a small blur: the pixel and eight round it, weighted to the middle
    vec3 sum = c * 4.0;
    sum += (texture(uScene, vUv + vec2(uTexel.x, 0.0)).rgb + texture(uScene, vUv - vec2(uTexel.x, 0.0)).rgb +
            texture(uScene, vUv + vec2(0.0, uTexel.y)).rgb + texture(uScene, vUv - vec2(0.0, uTexel.y)).rgb) * 2.0;
    sum += texture(uScene, vUv + uTexel).rgb + texture(uScene, vUv - uTexel).rgb +
           texture(uScene, vUv + vec2(uTexel.x, -uTexel.y)).rgb + texture(uScene, vUv + vec2(-uTexel.x, uTexel.y)).rgb;
    c = sum / 16.0;
  }
  if (uSharpen.x > 0.0 && uTexel.x == 0.0) {
    vec3 l = texture(uScene, vUv - vec2(uSharpen.x, 0.0)).rgb;
    vec3 r = texture(uScene, vUv + vec2(uSharpen.x, 0.0)).rgb;
    vec3 t = texture(uScene, vUv + vec2(0.0, uSharpen.y)).rgb;
    vec3 b = texture(uScene, vUv - vec2(0.0, uSharpen.y)).rgb;
    c += clamp((4.0 * c - l - r - t - b) * 0.12, vec3(-0.045), vec3(0.045));
  }
  outColour = vec4(clamp(uMatrix * c + uOffset, 0.0, 1.0), 1.0);
}
)";

unsigned compile(unsigned kind, const char* src) {
  unsigned s = glCreateShader(kind);
  const char* parts[2] = {shaderHeader(), src};
  glShaderSource(s, 2, parts, nullptr);
  glCompileShader(s);
  return s;
}

}  // namespace

PostFX::~PostFX() {
  if (fbo_) glDeleteFramebuffers(1, &fbo_);
  if (colour_) glDeleteTextures(1, &colour_);
  if (depth_) glDeleteRenderbuffers(1, &depth_);
  if (vbo_) glDeleteBuffers(1, &vbo_);
  if (vao_) glDeleteVertexArrays(1, &vao_);
  if (program_) glDeleteProgram(program_);
}

void PostFX::make(int width, int height) {
  if (!program_) {
    program_ = glCreateProgram();
    glAttachShader(program_, compile(GL_VERTEX_SHADER, VS));
    glAttachShader(program_, compile(GL_FRAGMENT_SHADER, FS));
    glLinkProgram(program_);
    const float quad[12] = {-1, -1, 1, -1, -1, 1, 1, -1, 1, 1, -1, 1};
    glGenVertexArrays(1, &vao_);
    glBindVertexArray(vao_);
    glGenBuffers(1, &vbo_);
    glBindBuffer(GL_ARRAY_BUFFER, vbo_);
    glBufferData(GL_ARRAY_BUFFER, sizeof(quad), quad, GL_STATIC_DRAW);
    glEnableVertexAttribArray(0);
    glVertexAttribPointer(0, 2, GL_FLOAT, GL_FALSE, 0, nullptr);
    glBindVertexArray(0);
  }
  if (fbo_ && width == w_ && height == h_) return;
  if (fbo_) {
    glDeleteFramebuffers(1, &fbo_);
    glDeleteTextures(1, &colour_);
    glDeleteRenderbuffers(1, &depth_);
  }
  w_ = width;
  h_ = height;
  glGenTextures(1, &colour_);
  glBindTexture(GL_TEXTURE_2D, colour_);
  glTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA8, width, height, 0, GL_RGBA, GL_UNSIGNED_BYTE, nullptr);
  glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR);
  glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR);
  glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE);
  glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE);
  glGenRenderbuffers(1, &depth_);
  glBindRenderbuffer(GL_RENDERBUFFER, depth_);
  glRenderbufferStorage(GL_RENDERBUFFER, GL_DEPTH_COMPONENT24, width, height);
  glGenFramebuffers(1, &fbo_);
  glBindFramebuffer(GL_FRAMEBUFFER, fbo_);
  glFramebufferTexture2D(GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_TEXTURE_2D, colour_, 0);
  glFramebufferRenderbuffer(GL_FRAMEBUFFER, GL_DEPTH_ATTACHMENT, GL_RENDERBUFFER, depth_);
  glBindFramebuffer(GL_FRAMEBUFFER, 0);
}

void PostFX::begin(int width, int height) {
  make(width, height);
  glBindFramebuffer(GL_FRAMEBUFFER, fbo_);
}

void PostFX::end(const float matrix[9], const float offset[3], float blur, int width, int height) {
  glBindFramebuffer(GL_FRAMEBUFFER, 0);
  glViewport(0, 0, width, height);
  glDisable(GL_DEPTH_TEST);
  glDisable(GL_CULL_FACE);
  glUseProgram(program_);
  // the matrix comes row by row; GL wants columns
  const float columns[9] = {matrix[0], matrix[3], matrix[6], matrix[1], matrix[4], matrix[7], matrix[2], matrix[5], matrix[8]};
  glUniformMatrix3fv(glGetUniformLocation(program_, "uMatrix"), 1, GL_FALSE, columns);
  glUniform2f(glGetUniformLocation(program_, "uSharpen"), width > w_ ? 1.0f / w_ : 0.0f, 1.0f / h_);
  glUniform3f(glGetUniformLocation(program_, "uOffset"), offset[0], offset[1], offset[2]);
  glUniform2f(glGetUniformLocation(program_, "uTexel"), blur / float(w_), blur / float(h_));
  glUniform1i(glGetUniformLocation(program_, "uScene"), 0);
  glActiveTexture(GL_TEXTURE0);
  glBindTexture(GL_TEXTURE_2D, colour_);
  glBindVertexArray(vao_);
  glDrawArrays(GL_TRIANGLES, 0, 6);
  glBindVertexArray(0);
  glEnable(GL_DEPTH_TEST);
  glEnable(GL_CULL_FACE);
}
