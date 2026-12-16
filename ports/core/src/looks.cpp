#include "looks.h"

#include <cstdio>
#include <fstream>
#include <sstream>

#include "files.h"
#include "gl.h"
#include "json.hpp"
#include "stb_image.h"

namespace {

std::string readAll(const std::string& path) {
  std::ifstream f(filePath(path), std::ios::binary);
  std::stringstream ss;
  ss << f.rdbuf();
  return ss.str();
}

/** A texture that repeats, mipmapped (and anisotropic where the GL offers it): 0 if there's no image. */
unsigned upload(const unsigned char* px, int w, int h, bool srgb) {
  if (!px || w <= 0 || h <= 0) return 0;
  unsigned t = 0;
  glGenTextures(1, &t);
  glBindTexture(GL_TEXTURE_2D, t);
  glPixelStorei(GL_UNPACK_ALIGNMENT, 1);
  glTexImage2D(GL_TEXTURE_2D, 0, srgb ? GL_SRGB8_ALPHA8 : GL_RGBA8, w, h, 0, GL_RGBA, GL_UNSIGNED_BYTE, px);
  glGenerateMipmap(GL_TEXTURE_2D);
  glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_REPEAT);
  glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_REPEAT);
  glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR_MIPMAP_LINEAR);
  glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR);
  // anisotropic filtering (the web game's 8), where the GL has it: the ground seen low doesn't blur
  float most = 0;
  glGetFloatv(0x84FF /* GL_MAX_TEXTURE_MAX_ANISOTROPY */, &most);
  if (glGetError() == GL_NO_ERROR && most > 1) glTexParameterf(GL_TEXTURE_2D, 0x84FE /* GL_TEXTURE_MAX_ANISOTROPY */, most < 8 ? most : 8);
  while (glGetError() != GL_NO_ERROR) {
  }
  glBindTexture(GL_TEXTURE_2D, 0);
  return t;
}

}  // namespace

Looks::Looks(const std::string& worldDir) {
  const nlohmann::json table = nlohmann::json::parse(readAll(worldDir + "looks.json"), nullptr, false);
  if (!table.is_object()) {
    std::printf("looks: no looks.json in the world (everything drawn plain)\n");
    return;
  }
  // each texture once, however many looks use it
  std::unordered_map<std::string, unsigned> loaded;
  auto image = [&](const std::string& file, bool srgb) -> unsigned {
    const auto hit = loaded.find(file);
    if (hit != loaded.end()) return hit->second;
    int w = 0, h = 0, n = 0;
    // (read through files.h, as every file: a folder named in any language opens on Windows too)
    const std::string bytes = readAll(file);
    unsigned char* px = bytes.empty() ? nullptr : stbi_load_from_memory(reinterpret_cast<const unsigned char*>(bytes.data()), int(bytes.size()), &w, &h, &n, 4);
    const unsigned t = upload(px, w, h, srgb);
    if (px) stbi_image_free(px);
    if (!t) std::printf("looks: no %s (that look draws plain)\n", file.c_str());
    else textures_.push_back(t);
    return loaded[file] = t;
  };
  auto detailImage = [&](const std::string& kind) -> unsigned {
    const std::string file = worldDir + "textures/detail-" + kind + ".rgba";
    const auto hit = loaded.find(file);
    if (hit != loaded.end()) return hit->second;
    const std::string raw = readAll(file);
    const int side = 256;
    const unsigned t = raw.size() == size_t(side) * side * 4 ? upload(reinterpret_cast<const unsigned char*>(raw.data()), side, side, false) : 0;
    if (!t) std::printf("looks: no %s (that look draws plain)\n", file.c_str());
    else textures_.push_back(t);
    return loaded[file] = t;
  };
  for (const auto& [name, spec] : table.items()) {
    SurfaceLook l;
    if (spec.contains("photo")) {
      const auto& p = spec["photo"];
      const std::string dir = worldDir + "textures/" + p.value("set", std::string()) + "/";
      l.colour = image(dir + "color.jpg", true);
      l.normal = image(dir + "normal.jpg", false);
      if (l.colour && l.normal) {
        l.photo = p.value("from", std::string("all sides")) == "above" ? 1 : 2;
        l.brightness = p.value("colour", std::string("photo")) == "brightness";
        l.photoScale = 1.0f / std::max(0.01f, p.value("metres", 3.0f));
        l.wash = p.value("wash", 0.0f);
        l.relief = p.value("relief", 1.0f);
        l.gain = p.value("gain", 2.0f);
      }
    }
    if (!l.photo && spec.contains("detail")) {
      const auto& d = spec["detail"];
      l.detailMap = detailImage(d.value("kind", std::string("ground")));
      if (l.detailMap) {
        l.detail = d.value("from", std::string("all sides")) == "above" ? 1 : 2;
        l.detailScale = 1.0f / std::max(0.01f, d.value("metres", 4.0f));
        l.strength = d.value("strength", 0.5f);
      }
    }
    l.water = spec.value("water", false);
    byName_[name] = int(looks_.size());
    looks_.push_back(l);
  }
  std::printf("looks: %zu looks, %zu textures\n", looks_.size(), textures_.size());
}

Looks::~Looks() {
  if (!textures_.empty()) glDeleteTextures(GLsizei(textures_.size()), textures_.data());
}

int Looks::index(const std::string& name) const {
  const auto it = byName_.find(name);
  return it == byName_.end() ? -1 : it->second;
}
