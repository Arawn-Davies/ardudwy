#include "splash.h"

#include <algorithm>
#include <fstream>
#include <sstream>

#include "files.h"
#include "gl.h"

#define STB_IMAGE_IMPLEMENTATION
#define STBI_ONLY_PNG
#define STBI_ONLY_JPEG  // (the world's photographs: looks.cpp)
#include "stb_image.h"

namespace {

const char* VS = R"(layout(location = 0) in vec2 aPos;
uniform vec4 uRect;  // x, y, width, height in clip space
out vec2 vUv;
void main() {
  vUv = vec2(aPos.x, 1.0 - aPos.y);
  gl_Position = vec4(uRect.xy + aPos * uRect.zw, 0.0, 1.0);
}
)";

const char* FS = R"(in vec2 vUv;
uniform sampler2D uLogo;
out vec4 outColour;
void main() { outColour = texture(uLogo, vUv); }
)";

unsigned compile(unsigned kind, const char* src) {
  unsigned s = glCreateShader(kind);
  const char* parts[2] = {shaderHeader(), src};
  glShaderSource(s, 2, parts, nullptr);
  glCompileShader(s);
  return s;
}

}  // namespace

Splash::Splash(const std::string& png) {
  int n = 0;
  // (read through files.h, as every file: a folder named in any language opens on Windows too)
  std::string bytes;
  {
    std::ifstream f(filePath(png), std::ios::binary);
    std::stringstream ss;
    ss << f.rdbuf();
    bytes = ss.str();
  }
  unsigned char* px = bytes.empty() ? nullptr : stbi_load_from_memory(reinterpret_cast<const unsigned char*>(bytes.data()), int(bytes.size()), &logoW_, &logoH_, &n, 4);
  if (!px) return;
  glGenTextures(1, &texture_);
  glBindTexture(GL_TEXTURE_2D, texture_);
  glTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA, logoW_, logoH_, 0, GL_RGBA, GL_UNSIGNED_BYTE, px);
  glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR);
  glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR);
  glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE);
  glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE);
  stbi_image_free(px);
  program_ = glCreateProgram();
  glAttachShader(program_, compile(GL_VERTEX_SHADER, VS));
  glAttachShader(program_, compile(GL_FRAGMENT_SHADER, FS));
  glLinkProgram(program_);
  const float quad[] = {0, 0, 1, 0, 0, 1, 1, 1};
  glGenVertexArrays(1, &vao_);
  glBindVertexArray(vao_);
  glGenBuffers(1, &vbo_);
  glBindBuffer(GL_ARRAY_BUFFER, vbo_);
  glBufferData(GL_ARRAY_BUFFER, sizeof quad, quad, GL_STATIC_DRAW);
  glEnableVertexAttribArray(0);
  glVertexAttribPointer(0, 2, GL_FLOAT, GL_FALSE, 0, nullptr);
  glBindVertexArray(0);
}

Splash::~Splash() {
  if (texture_) glDeleteTextures(1, &texture_);
  if (vbo_) glDeleteBuffers(1, &vbo_);
  if (vao_) glDeleteVertexArrays(1, &vao_);
  if (program_) glDeleteProgram(program_);
}

void Splash::draw(int width, int height) {
  glViewport(0, 0, width, height);
  glClearColor(0.043f, 0.059f, 0.078f, 1);  // #0b0f14, as the web splash
  glClear(GL_COLOR_BUFFER_BIT | GL_DEPTH_BUFFER_BIT);
  if (!texture_) return;
  // the logo in the middle, 45% of the screen's height
  const float h = 0.9f, w = h * float(height) / float(std::max(width, 1)) * float(logoW_) / float(logoH_);
  glDisable(GL_DEPTH_TEST);
  glDisable(GL_CULL_FACE);
  glEnable(GL_BLEND);
  glBlendFunc(GL_SRC_ALPHA, GL_ONE_MINUS_SRC_ALPHA);
  glUseProgram(program_);
  glUniform4f(glGetUniformLocation(program_, "uRect"), -w / 2, -h / 2 + 0.08f, w, h);
  glUniform1i(glGetUniformLocation(program_, "uLogo"), 0);
  glActiveTexture(GL_TEXTURE0);
  glBindTexture(GL_TEXTURE_2D, texture_);
  glBindVertexArray(vao_);
  glDrawArrays(GL_TRIANGLE_STRIP, 0, 4);
  glBindVertexArray(0);
  glDisable(GL_BLEND);
}
