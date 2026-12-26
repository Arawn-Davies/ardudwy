#include <algorithm>
#include "script.h"
#include "files.h"

#include "json.hpp"

#include <cctype>
#include <cmath>
#include <cstdio>
#include <fstream>
#include <sstream>
#include <stdexcept>

#include "quickjs.h"

struct Script::Impl {
  JSRuntime* rt = nullptr;
  JSContext* ctx = nullptr;
  JSValue game = JS_UNDEFINED;
  JSValue player = JS_UNDEFINED;
  JSValue stepFn = JS_UNDEFINED;
  JSValue world = JS_UNDEFINED;
  JSValue sky = JS_UNDEFINED;
  JSValue menu = JS_UNDEFINED;
  JSValue town = JS_UNDEFINED;
};

namespace {

std::string exceptionText(JSContext* ctx) {
  JSValue e = JS_GetException(ctx);
  const char* s = JS_ToCString(ctx, e);
  std::string out = s ? s : "(unknown)";
  JS_FreeCString(ctx, s);
  JSValue stack = JS_GetPropertyStr(ctx, e, "stack");
  if (JS_IsString(stack)) {
    const char* st = JS_ToCString(ctx, stack);
    out += "\n";
    out += st;
    JS_FreeCString(ctx, st);
  }
  JS_FreeValue(ctx, stack);
  JS_FreeValue(ctx, e);
  return out;
}

void check(JSContext* ctx, JSValue v, const char* what) {
  if (JS_IsException(v)) throw std::runtime_error(std::string(what) + ": " + exceptionText(ctx));
}

double num(JSContext* ctx, JSValueConst obj, const char* name) {
  JSValue v = JS_GetPropertyStr(ctx, obj, name);
  double d = 0;
  JS_ToFloat64(ctx, &d, v);
  JS_FreeValue(ctx, v);
  return d;
}

// floorAt(x, z) for the JS side: the C++ ground
JSValue floorAtJs(JSContext* ctx, JSValueConst, int argc, JSValueConst* argv) {
  auto* self = static_cast<Script*>(JS_GetContextOpaque(ctx));
  double x = 0, z = 0;
  if (argc >= 2) {
    JS_ToFloat64(ctx, &x, argv[0]);
    JS_ToFloat64(ctx, &z, argv[1]);
  }
  return JS_NewFloat64(ctx, self->floorAt(float(x), float(z)));
}

template <typename T>
std::vector<T> typedArrayOf(JSContext* ctx, JSValueConst v) {
  std::vector<T> out;
  if (JS_IsObject(v)) {
    size_t offset = 0, length = 0, per = 0;
    JSValue buf = JS_GetTypedArrayBuffer(ctx, v, &offset, &length, &per);
    if (!JS_IsException(buf)) {
      size_t size = 0;
      uint8_t* data = JS_GetArrayBuffer(ctx, &size, buf);
      if (data && per == sizeof(T)) out.assign(reinterpret_cast<T*>(data + offset), reinterpret_cast<T*>(data + offset + length));
      JS_FreeValue(ctx, buf);
    } else {
      JS_FreeValue(ctx, JS_GetException(ctx));
    }
  }
  return out;
}

template <typename T>
std::vector<T> typedArray(JSContext* ctx, JSValueConst obj, const char* name) {
  JSValue v = JS_GetPropertyStr(ctx, obj, name);
  std::vector<T> out = typedArrayOf<T>(ctx, v);
  JS_FreeValue(ctx, v);
  return out;
}

Arrays readArrays(JSContext* ctx, JSValueConst obj) {
  Arrays a;
  a.position = typedArray<float>(ctx, obj, "position");
  a.normal = typedArray<float>(ctx, obj, "normal");
  a.colour = typedArray<float>(ctx, obj, "colour");
  a.code = typedArray<float>(ctx, obj, "code");
  a.index = typedArray<uint32_t>(ctx, obj, "index");
  return a;
}

std::string str(JSContext* ctx, JSValueConst obj, const char* name) {
  JSValue v = JS_GetPropertyStr(ctx, obj, name);
  const char* s = JS_ToCString(ctx, v);
  std::string out = s ? s : "";
  JS_FreeCString(ctx, s);
  JS_FreeValue(ctx, v);
  return out;
}

/** obj.name(args...), checked; the caller frees the result. */
JSValue callMethod(JSContext* ctx, JSValueConst obj, const char* name, int argc, JSValue* argv) {
  JSValue fn = JS_GetPropertyStr(ctx, obj, name);
  JSValue r = JS_Call(ctx, fn, obj, argc, argv);
  JS_FreeValue(ctx, fn);
  for (int k = 0; k < argc; k++) JS_FreeValue(ctx, argv[k]);
  check(ctx, r, name);
  return r;
}

// console.log / warn / error for the JS side: to stdout (the log on the Switch's card)
JSValue consoleLog(JSContext* ctx, JSValueConst, int argc, JSValueConst* argv) {
  for (int k = 0; k < argc; k++) {
    const char* s = JS_ToCString(ctx, argv[k]);
    std::printf(k ? " %s" : "%s", s ? s : "");
    JS_FreeCString(ctx, s);
  }
  std::printf("\n");
  return JS_UNDEFINED;
}

// localStorage for the JS side, as the browser's: each key a file in the storage folder, written whole to a
// temporary file and renamed over the old one, so a game cut off mid-save keeps the last good one
std::string storageDir;
std::string keyFile(JSContext* ctx, JSValueConst key) {
  const char* k = JS_ToCString(ctx, key);
  std::string name;
  for (const char* c = k ? k : ""; *c; c++) name += (std::isalnum(static_cast<unsigned char>(*c)) || *c == '-' || *c == '.') ? *c : '_';
  JS_FreeCString(ctx, k);
  return storageDir + name + ".json";
}
JSValue storageGet(JSContext* ctx, JSValueConst, int argc, JSValueConst* argv) {
  if (storageDir.empty() || argc < 1) return JS_NULL;
  const std::string path = keyFile(ctx, argv[0]);
  std::ifstream f(filePath(path), std::ios::binary);
  if (!f) f.open(filePath(path + ".bak"), std::ios::binary);  // (cut off between storageSet's two renames)
  if (!f) return JS_NULL;
  std::stringstream ss;
  ss << f.rdbuf();
  const std::string v = ss.str();
  return JS_NewStringLen(ctx, v.data(), v.size());
}
JSValue storageSet(JSContext* ctx, JSValueConst, int argc, JSValueConst* argv) {
  if (storageDir.empty() || argc < 2) return JS_UNDEFINED;
  const std::string path = keyFile(ctx, argv[0]);
  size_t n = 0;
  const char* v = JS_ToCStringLen(ctx, &n, argv[1]);
  bool written = false;
  if (v) {
    std::ofstream f(filePath(path + ".tmp"), std::ios::binary | std::ios::trunc);
    if (f) {
      f.write(v, std::streamsize(n));
      f.close();
      written = !f.fail();
    }
  }
  JS_FreeCString(ctx, v);
  // only a whole new file replaces the old one: a full card leaves the last good save where it was
  if (!written) {
    removeFile(path + ".tmp");
    return JS_UNDEFINED;
  }
  if (renameFile(path + ".tmp", path) != 0) {  // (an atomic replacement, where rename can replace a file)
    // Windows' can't, nor the Switch's card's. Keep the previous copy
    // until the replacement is safely in place.
    const std::string backup = path + ".bak";
    removeFile(backup);
    const bool moved = renameFile(path, backup) == 0;
    if (renameFile(path + ".tmp", path) != 0) {
      if (moved) renameFile(backup, path);
    } else if (moved) removeFile(backup);
  }
  return JS_UNDEFINED;
}
JSValue storageRemove(JSContext* ctx, JSValueConst, int argc, JSValueConst* argv) {
  if (!storageDir.empty() && argc >= 1) {
    const std::string path = keyFile(ctx, argv[0]);
    removeFile(path);
    removeFile(path + ".bak");
  }
  return JS_UNDEFINED;
}

}  // namespace

Script::Script(const std::string& source, std::function<float(float, float)> floor, const std::string& storage, const std::string& region) : floorAt(std::move(floor)), impl_(new Impl) {
  storageDir = storage;
  impl_->rt = JS_NewRuntime();
  impl_->ctx = JS_NewContext(impl_->rt);
  JS_SetContextOpaque(impl_->ctx, this);
  {
    JSValue global = JS_GetGlobalObject(impl_->ctx);
    JSValue console = JS_NewObject(impl_->ctx);
    for (const char* name : {"log", "info", "warn", "error"}) JS_SetPropertyStr(impl_->ctx, console, name, JS_NewCFunction(impl_->ctx, consoleLog, name, 1));
    JS_SetPropertyStr(impl_->ctx, global, "console", console);
    JSValue ls = JS_NewObject(impl_->ctx);
    JS_SetPropertyStr(impl_->ctx, ls, "getItem", JS_NewCFunction(impl_->ctx, storageGet, "getItem", 1));
    JS_SetPropertyStr(impl_->ctx, ls, "setItem", JS_NewCFunction(impl_->ctx, storageSet, "setItem", 2));
    JS_SetPropertyStr(impl_->ctx, ls, "removeItem", JS_NewCFunction(impl_->ctx, storageRemove, "removeItem", 1));
    JS_SetPropertyStr(impl_->ctx, global, "localStorage", ls);
    // the region played, as the web game's address names it, by itself (src/region/active.ts reads location.search as
    // the logic loads; the worlds joined on are the host's own: Pack::joined)
    if (!region.empty()) {
      JSValue loc = JS_NewObject(impl_->ctx);
      JS_SetPropertyStr(impl_->ctx, loc, "search", JS_NewString(impl_->ctx, ("?region=" + region + "&alone").c_str()));
      JS_SetPropertyStr(impl_->ctx, global, "location", loc);
    }
    JS_FreeValue(impl_->ctx, global);
  }
  JSValue r = JS_Eval(impl_->ctx, source.c_str(), source.size(), "logic.js", JS_EVAL_TYPE_GLOBAL);
  check(impl_->ctx, r, "logic.js");
  JS_FreeValue(impl_->ctx, r);
  JSValue global = JS_GetGlobalObject(impl_->ctx);
  impl_->game = JS_GetPropertyStr(impl_->ctx, global, "Game");
  JS_FreeValue(impl_->ctx, global);
  if (!JS_IsObject(impl_->game)) throw std::runtime_error("logic.js didn't define Game");
}

Script::~Script() {
  JSContext* ctx = impl_->ctx;
  JS_FreeValue(ctx, impl_->stepFn);
  JS_FreeValue(ctx, impl_->player);
  JS_FreeValue(ctx, impl_->world);
  JS_FreeValue(ctx, impl_->sky);
  JS_FreeValue(ctx, impl_->menu);
  JS_FreeValue(ctx, impl_->town);
  JS_FreeValue(ctx, impl_->game);
  JS_FreeContext(ctx);
  JS_FreeRuntime(impl_->rt);
  delete impl_;
}

void Script::createPlayer(float x, float z, const std::string& placesJson, const std::string& lang) {
  JSContext* ctx = impl_->ctx;
  JSValue places = JS_ParseJSON(ctx, placesJson.c_str(), placesJson.size(), "places.json");
  check(ctx, places, "places.json");
  JSValue fn = JS_GetPropertyStr(ctx, impl_->game, "createPlayer");
  JSValue args[5] = {JS_NewFloat64(ctx, x), JS_NewFloat64(ctx, z), JS_NewCFunction(ctx, floorAtJs, "floorAt", 2), places,
                     JS_NewString(ctx, lang.c_str())};
  JSValue p = JS_Call(ctx, fn, impl_->game, 5, args);
  for (JSValue& a : args) JS_FreeValue(ctx, a);
  JS_FreeValue(ctx, fn);
  check(ctx, p, "createPlayer");
  JS_FreeValue(ctx, impl_->player);
  JS_FreeValue(ctx, impl_->stepFn);
  impl_->player = p;
  impl_->stepFn = JS_GetPropertyStr(ctx, p, "step");
}

View Script::step(const PadInput& pad, float dt) {
  JSContext* ctx = impl_->ctx;
  JSValue in = JS_NewObject(ctx);
  JS_SetPropertyStr(ctx, in, "moveX", JS_NewFloat64(ctx, pad.moveX));
  JS_SetPropertyStr(ctx, in, "moveY", JS_NewFloat64(ctx, pad.moveY));
  JS_SetPropertyStr(ctx, in, "lookX", JS_NewFloat64(ctx, pad.lookX));
  JS_SetPropertyStr(ctx, in, "lookY", JS_NewFloat64(ctx, pad.lookY));
  JS_SetPropertyStr(ctx, in, "run", JS_NewBool(ctx, pad.run));
  JS_SetPropertyStr(ctx, in, "jump", JS_NewBool(ctx, pad.jump));
  JS_SetPropertyStr(ctx, in, "throttle", JS_NewFloat64(ctx, pad.throttle));
  JS_SetPropertyStr(ctx, in, "brake", JS_NewFloat64(ctx, pad.brake));
  JS_SetPropertyStr(ctx, in, "use", JS_NewBool(ctx, pad.use));
  JS_SetPropertyStr(ctx, in, "fly", JS_NewBool(ctx, pad.fly));
  JS_SetPropertyStr(ctx, in, "keyboard", JS_NewBool(ctx, pad.keyboard));
  JS_SetPropertyStr(ctx, in, "lb", JS_NewBool(ctx, pad.lb));
  JS_SetPropertyStr(ctx, in, "summon", JS_NewBool(ctx, pad.summon));
  JS_SetPropertyStr(ctx, in, "sink", JS_NewBool(ctx, pad.sink));
  JS_SetPropertyStr(ctx, in, "rb", JS_NewBool(ctx, pad.rb));
  JS_SetPropertyStr(ctx, in, "a", JS_NewBool(ctx, pad.a));
  JS_SetPropertyStr(ctx, in, "b", JS_NewBool(ctx, pad.b));
  JS_SetPropertyStr(ctx, in, "up", JS_NewBool(ctx, pad.up));
  JS_SetPropertyStr(ctx, in, "down", JS_NewBool(ctx, pad.down));
  JS_SetPropertyStr(ctx, in, "x", JS_NewBool(ctx, pad.x));
  JS_SetPropertyStr(ctx, in, "left", JS_NewBool(ctx, pad.left));
  JS_SetPropertyStr(ctx, in, "right", JS_NewBool(ctx, pad.right));
  // the desktops' keyboard and mouse (not set on a controller-only port)
  if (!pad.keysHeld.empty() || !pad.keysPressed.empty() || pad.mouseDX != 0 || pad.mouseDY != 0) {
    auto list = [ctx](const std::vector<std::string>& names) {
      JSValue a = JS_NewArray(ctx);
      for (size_t k = 0; k < names.size(); k++) JS_SetPropertyUint32(ctx, a, uint32_t(k), JS_NewString(ctx, names[k].c_str()));
      return a;
    };
    JS_SetPropertyStr(ctx, in, "keysHeld", list(pad.keysHeld));
    JS_SetPropertyStr(ctx, in, "keysPressed", list(pad.keysPressed));
    JS_SetPropertyStr(ctx, in, "mouseX", JS_NewFloat64(ctx, pad.mouseDX));
    JS_SetPropertyStr(ctx, in, "mouseY", JS_NewFloat64(ctx, pad.mouseDY));
  }
  JSValue args[2] = {in, JS_NewFloat64(ctx, dt)};
  JSValue r = JS_Call(ctx, impl_->stepFn, impl_->player, 2, args);
  JS_FreeValue(ctx, args[0]);
  JS_FreeValue(ctx, args[1]);
  check(ctx, r, "step");
  View v;
  v.x = float(num(ctx, r, "x"));
  v.y = float(num(ctx, r, "y"));
  v.z = float(num(ctx, r, "z"));
  v.yaw = float(num(ctx, r, "yaw"));
  v.pitch = float(num(ctx, r, "pitch"));
  JSValue cam = JS_GetPropertyStr(ctx, r, "camera"), target = JS_GetPropertyStr(ctx, r, "target");
  v.camX = float(num(ctx, cam, "x"));
  v.camY = float(num(ctx, cam, "y"));
  v.camZ = float(num(ctx, cam, "z"));
  v.lookX = float(num(ctx, target, "x"));
  v.lookY = float(num(ctx, target, "y"));
  v.lookZ = float(num(ctx, target, "z"));
  JS_FreeValue(ctx, cam);
  JS_FreeValue(ctx, target);
  JSValue place = JS_GetPropertyStr(ctx, r, "place");
  const char* s = JS_ToCString(ctx, place);
  v.place = s ? s : "";
  JS_FreeCString(ctx, s);
  JS_FreeValue(ctx, place);
  const auto modeName = str(ctx, r, "mode");
  v.treeFalls = typedArray<float>(ctx, r, "treeFalls");
  v.paneHits = typedArray<float>(ctx, r, "paneHits");
  v.driving = modeName == "drive";
  if (v.driving) {
    v.beamYaw = float(num(ctx, r, "beamYaw"));
    v.headlights = std::isfinite(v.beamYaw);
    if (v.headlights) v.beamPitch = float(num(ctx, r, "beamPitch"));
  }
  v.flying = modeName == "pilot" || modeName == "fly";
  v.mph = float(num(ctx, r, "mph"));
  {
    const double tank = num(ctx, r, "nitroTank");
    v.nitroTank = std::isnan(tank) ? -1.0f : float(tank);
    v.nitroOn = num(ctx, r, "nitroOn") > 0.5;
  }
  v.hint = str(ctx, r, "hint");
  v.vehicle = str(ctx, r, "vehicle");
  v.drink = str(ctx, r, "drink");
  {
    JSValue tk = JS_GetPropertyStr(ctx, r, "talk");
    if (JS_IsObject(tk)) {
      v.talkSay = str(ctx, tk, "say");
      v.talkPick = int(num(ctx, tk, "pick"));
      JSValue cs = JS_GetPropertyStr(ctx, tk, "choices");
      for (int k = 0, n = int(num(ctx, cs, "length")); k < n; k++) {
        JSValue c = JS_GetPropertyUint32(ctx, cs, uint32_t(k));
        const char* cc = JS_ToCString(ctx, c);
        v.talkChoices.push_back(cc ? cc : "");
        JS_FreeCString(ctx, cc);
        JS_FreeValue(ctx, c);
      }
      JS_FreeValue(ctx, cs);
    }
    JS_FreeValue(ctx, tk);
  }
  v.scope = float(num(ctx, r, "scope"));
  v.panel = str(ctx, r, "panel");
  {
    JSValue wh = JS_GetPropertyStr(ctx, r, "wheel");
    if (JS_IsObject(wh)) {
      v.wheelHover = int(num(ctx, wh, "hover"));
      v.wheelCurrent = str(ctx, wh, "current");
      JSValue sl = JS_GetPropertyStr(ctx, wh, "slots");
      for (int k = 0, n = int(num(ctx, sl, "length")); k < n; k++) {
        JSValue e = JS_GetPropertyUint32(ctx, sl, uint32_t(k));
        JSValue em = JS_GetPropertyStr(ctx, e, "empty");
        v.wheel.push_back({str(ctx, e, "label"), str(ctx, e, "weapon"), str(ctx, e, "more"), bool(JS_ToBool(ctx, em))});
        JS_FreeValue(ctx, em);
        JS_FreeValue(ctx, e);
      }
      JS_FreeValue(ctx, sl);
    }
    JS_FreeValue(ctx, wh);
  }
  v.roll = float(num(ctx, r, "roll"));
  {
    JSValue u = JS_GetPropertyStr(ctx, r, "up");
    if (JS_IsObject(u)) {
      v.upX = float(num(ctx, u, "x"));
      v.upY = float(num(ctx, u, "y"));
      v.upZ = float(num(ctx, u, "z"));
    } else {
      v.upX = v.upY = v.upZ = 0;
    }
    JS_FreeValue(ctx, u);
  }
  const double scale = num(ctx, r, "sceneScale");
  v.sceneScale = scale >= 0.7 && scale <= 1 ? float(scale) : 0;
  v.fovScale = float(num(ctx, r, "fovScale"));
  {
    const double n = num(ctx, r, "near");
    v.nearPlane = n > 0 ? float(n) : 0.5f;  // (an older logic bundle without it: as before)
  }
  {
    JSValue f = JS_GetPropertyStr(ctx, r, "filter");
    auto read = [&](const char* name, float* out, int n) {
      JSValue a = JS_GetPropertyStr(ctx, f, name);
      for (int k = 0; k < n; k++) {
        JSValue e = JS_GetPropertyUint32(ctx, a, uint32_t(k));
        double d = 0;
        JS_ToFloat64(ctx, &d, e);
        out[k] = float(d);
        JS_FreeValue(ctx, e);
      }
      JS_FreeValue(ctx, a);
    };
    read("matrix", v.colour, 9);
    read("offset", v.offset, 3);
    v.blur = float(num(ctx, f, "blur"));
    JS_FreeValue(ctx, f);
  }
  JS_FreeValue(ctx, r);
  return v;
}

double Script::look(const std::string& name) {
  JSValue look = JS_GetPropertyStr(impl_->ctx, impl_->game, "look");
  const double v = num(impl_->ctx, look, name.c_str());
  JS_FreeValue(impl_->ctx, look);
  return v;
}

std::string Script::text(const std::string& name) { return str(impl_->ctx, impl_->game, name.c_str()); }

std::unordered_map<std::string, uint32_t> Script::coverColours() {
  JSContext* ctx = impl_->ctx;
  std::unordered_map<std::string, uint32_t> out;
  JSValue look = JS_GetPropertyStr(ctx, impl_->game, "look");
  JSValue cover = JS_GetPropertyStr(ctx, look, "COVER_COLOURS");
  JSPropertyEnum* props = nullptr;
  uint32_t n = 0;
  if (JS_GetOwnPropertyNames(ctx, &props, &n, cover, JS_GPN_STRING_MASK | JS_GPN_ENUM_ONLY) == 0) {
    for (uint32_t k = 0; k < n; k++) {
      const char* name = JS_AtomToCString(ctx, props[k].atom);
      JSValue v = JS_GetProperty(ctx, cover, props[k].atom);
      double d = 0;
      JS_ToFloat64(ctx, &d, v);
      out[name] = uint32_t(d);
      JS_FreeValue(ctx, v);
      JS_FreeCString(ctx, name);
      JS_FreeAtom(ctx, props[k].atom);
    }
    js_free(ctx, props);
  }
  JS_FreeValue(ctx, cover);
  JS_FreeValue(ctx, look);
  return out;
}


// The original logic bundle did not export material properties.
static float surfaceValue(JSContext* ctx, JSValueConst m, const char* name, float fallback) {
  const double v = num(ctx, m, name);
  return std::isfinite(v) ? std::clamp(float(v), 0.f, 1.f) : fallback;
}

// Pattern IDs are discrete. The [0,1] range used for roughness would
// silently turn every patterned surface into cloth.
static float detailKind(JSContext* ctx, JSValueConst m) {
  const double v = num(ctx, m, "detailKind");
  return v >= 1 && v <= 11 && v == std::floor(v) ? float(v) : 0.f;  // (the last: LAMPLIGHT's, world/lampPools.ts)
}

void Script::moversFrame(std::vector<MoverShape>& added, std::vector<MoverDraw>& draws, float camX, float camZ, std::vector<int>* removed, std::vector<MoverSkin>* skins) {
  JSContext* ctx = impl_->ctx;
  JSValue args[2] = {JS_NewFloat64(ctx, camX), JS_NewFloat64(ctx, camZ)};
  JSValue r = callMethod(ctx, impl_->game, "moversFrame", 2, args);
  JSValue a = JS_GetPropertyStr(ctx, r, "added");
  for (int k = 0, n = int(num(ctx, a, "length")); k < n; k++) {
    JSValue m = JS_GetPropertyUint32(ctx, a, uint32_t(k));
    added.push_back({int(num(ctx, m, "id")), {readArrays(ctx, m), uint32_t(num(ctx, m, "hex")), float(num(ctx, m, "glow")), surfaceValue(ctx, m, "roughness", 1), surfaceValue(ctx, m, "metalness", 0), detailKind(ctx, m), num(ctx, m, "twoSided") > 0.5}, str(ctx, m, "look"), typedArray<uint8_t>(ctx, m, "bone"), typedArray<float>(ctx, m, "share")});
    JS_FreeValue(ctx, m);
  }
  JS_FreeValue(ctx, a);
  if (skins) {
    JSValue s = JS_GetPropertyStr(ctx, r, "skins");
    for (int k = 0, n = int(num(ctx, s, "length")); k < n; k++) {
      JSValue m = JS_GetPropertyUint32(ctx, s, uint32_t(k));
      skins->push_back({int(num(ctx, m, "id")), typedArray<float>(ctx, m, "matrices")});
      JS_FreeValue(ctx, m);
    }
    JS_FreeValue(ctx, s);
  }
  if (removed) {
    JSValue rm = JS_GetPropertyStr(ctx, r, "removed");
    for (int k = 0, n = int(num(ctx, rm, "length")); k < n; k++) {
      JSValue v = JS_GetPropertyUint32(ctx, rm, uint32_t(k));
      int32_t id = 0;
      JS_ToInt32(ctx, &id, v);
      removed->push_back(id);
      JS_FreeValue(ctx, v);
    }
    JS_FreeValue(ctx, rm);
  }
  JSValue d = JS_GetPropertyStr(ctx, r, "draws");
  for (int k = 0, n = int(num(ctx, d, "length")); k < n; k++) {
    JSValue m = JS_GetPropertyUint32(ctx, d, uint32_t(k));
    JSValue un = JS_GetPropertyStr(ctx, m, "unlit");
    const double al = num(ctx, m, "alpha");
    draws.push_back({int(num(ctx, m, "id")), typedArray<float>(ctx, m, "matrices"), typedArray<float>(ctx, m, "colours"), std::isnan(al) ? 1.0f : float(al), bool(JS_ToBool(ctx, un))});
    JS_FreeValue(ctx, un);
    JS_FreeValue(ctx, m);
  }
  JS_FreeValue(ctx, d);
  JS_FreeValue(ctx, r);
}

int Script::setSolids(const std::vector<uint8_t>& bytes, float tileSize) {
  JSContext* ctx = impl_->ctx;
  JSValue args[2] = {JS_NewArrayBufferCopy(ctx, bytes.data(), bytes.size()), JS_NewFloat64(ctx, tileSize)};
  JSValue r = callMethod(ctx, impl_->game, "setSolids", 2, args);
  int32_t n = 0;
  JS_ToInt32(ctx, &n, r);
  JS_FreeValue(ctx, r);
  return n;
}

int Script::setSectors(const std::string& json, float radius) {
  JSContext* ctx = impl_->ctx;
  JSValue args[2] = {JS_NewString(ctx, json.c_str()), JS_NewFloat64(ctx, radius)};
  JSValue r = callMethod(ctx, impl_->game, "setSectors", 2, args);
  int32_t n = 0;
  JS_ToInt32(ctx, &n, r);
  JS_FreeValue(ctx, r);
  return n;
}

void Script::nativeVideo(bool& eryri, int& textures, float& distance) {
  JSContext* ctx = impl_->ctx;
  JSValue r = callMethod(ctx, impl_->game, "nativeVideo", 0, nullptr);
  const char* s = JS_ToCString(ctx, r);
  const nlohmann::json j = nlohmann::json::parse(s ? s : "{}", nullptr, false);
  JS_FreeCString(ctx, s);
  JS_FreeValue(ctx, r);
  eryri = j.is_object() && j.value("engine", std::string()) == "eryri";
  distance = j.is_object() ? j.value("distance", 1.f) : 1.f;
  textures = j.is_object() ? j.value("textures", 1) : 1;
}

void Script::nativeEryriFailed(const std::string& reason) {
  JSValue args[1] = {JS_NewString(impl_->ctx, reason.c_str())};
  JS_FreeValue(impl_->ctx, callMethod(impl_->ctx, impl_->game, "nativeEryriFailed", 1, args));
}

std::string Script::travelPending() {
  JSContext* ctx = impl_->ctx;
  JSValue r = callMethod(ctx, impl_->game, "travelPending", 0, nullptr);
  const char* s = JS_ToCString(ctx, r);
  std::string out = s ? s : "";
  JS_FreeCString(ctx, s);
  JS_FreeValue(ctx, r);
  return out;
}

bool Script::arrive(const std::string& text) {
  JSContext* ctx = impl_->ctx;
  JSValue args[1] = {JS_NewString(ctx, text.c_str())};
  JSValue r = callMethod(ctx, impl_->game, "arrive", 1, args);  // (its arguments freed by callMethod)
  const bool ok = JS_ToBool(ctx, r) > 0;
  JS_FreeValue(ctx, r);
  return ok;
}

bool Script::groundCut(float out[7]) {
  JSContext* ctx = impl_->ctx;
  JSValue r = callMethod(ctx, impl_->game, "groundCut", 0, nullptr);
  const char* s = JS_ToCString(ctx, r);
  const std::string text = s ? s : "";
  JS_FreeCString(ctx, s);
  JS_FreeValue(ctx, r);
  if (text.empty()) return false;
  return std::sscanf(text.c_str(), "%f,%f,%f,%f,%f,%f,%f", &out[0], &out[1], &out[2], &out[3], &out[4], &out[5], &out[6]) == 7;
}

std::string Script::sectorUpdate(float x, float z) {
  JSContext* ctx = impl_->ctx;
  JSValue args[2] = {JS_NewFloat64(ctx, x), JS_NewFloat64(ctx, z)};
  JSValue r = callMethod(ctx, impl_->game, "sectorUpdate", 2, args);
  const char* s = JS_ToCString(ctx, r);
  std::string out = s ? s : "";
  JS_FreeCString(ctx, s);
  JS_FreeValue(ctx, r);
  return out;
}

void Script::addSector(const std::string& key, const std::vector<uint8_t>& solids, const std::string& decks, const std::string& roads, const std::string& buildings, float x, float z) {
  JSContext* ctx = impl_->ctx;
  JSValue args[7] = {JS_NewString(ctx, key.c_str()), JS_NewArrayBufferCopy(ctx, solids.data(), solids.size()), JS_NewString(ctx, decks.c_str()), JS_NewString(ctx, roads.c_str()), JS_NewString(ctx, buildings.c_str()), JS_NewFloat64(ctx, x), JS_NewFloat64(ctx, z)};
  JS_FreeValue(ctx, callMethod(ctx, impl_->game, "addSector", 7, args));
}

void Script::setJoins(const std::string& json) {
  JSValue args[1] = {JS_NewString(impl_->ctx, json.c_str())};
  JS_FreeValue(impl_->ctx, callMethod(impl_->ctx, impl_->game, "setJoins", 1, args));
}

std::string Script::joined(const std::string& kind, const std::string& text, const std::vector<Joined>& others) {
  if (others.empty()) return text;
  nlohmann::json list = nlohmann::json::array();
  for (const Joined& o : others) list.push_back({{"x", o.x}, {"z", o.z}, {"text", o.text}});
  JSContext* ctx = impl_->ctx;
  JSValue args[3] = {JS_NewString(ctx, kind.c_str()), JS_NewString(ctx, text.c_str()), JS_NewString(ctx, list.dump().c_str())};
  JSValue r = callMethod(ctx, impl_->game, "joined", 3, args);
  const char* s = JS_ToCString(ctx, r);
  std::string out = s ? s : "";
  JS_FreeCString(ctx, s);
  JS_FreeValue(ctx, r);
  return out;
}

void Script::dropSector(const std::string& key) {
  JSContext* ctx = impl_->ctx;
  JSValue args[1] = {JS_NewString(ctx, key.c_str())};
  JS_FreeValue(ctx, callMethod(ctx, impl_->game, "dropSector", 1, args));
}

void Script::relayerSectors(float tileSize) {
  JSContext* ctx = impl_->ctx;
  JSValue args[1] = {JS_NewFloat64(ctx, tileSize)};
  JS_FreeValue(ctx, callMethod(ctx, impl_->game, "relayerSectors", 1, args));
}

size_t Script::heapBytes() const {
  JSMemoryUsage u;
  JS_ComputeMemoryUsage(impl_->rt, &u);
  return size_t(u.malloc_size);
}

void Script::cleanUpAt(size_t bytes) { JS_SetGCThreshold(impl_->rt, bytes); }

size_t Script::cleanUpDueAt() const { return JS_GetGCThreshold(impl_->rt); }

std::string Script::heapReport() const {
  JSMemoryUsage u;
  JS_ComputeMemoryUsage(impl_->rt, &u);
  char out[320];
  std::snprintf(out, sizeof out, "objects %lldk (%lld MB), strings %lldk (%lld MB), arrays %lldk with %lldk elements, binary %lld MB, props %lld MB, shapes %lld MB",
                (long long)u.obj_count / 1000, (long long)u.obj_size >> 20, (long long)u.str_count / 1000, (long long)u.str_size >> 20, (long long)u.array_count / 1000,
                (long long)u.fast_array_elements / 1000, (long long)u.binary_object_size >> 20, (long long)u.prop_size >> 20, (long long)u.shape_size >> 20);
  return out;
}

bool Script::sectorWork(double ms) {
  JSContext* ctx = impl_->ctx;
  JSValue args[1] = {JS_NewFloat64(ctx, ms)};
  JSValue r = callMethod(ctx, impl_->game, "sectorWork", 1, args);
  const bool ready = JS_ToBool(ctx, r) > 0;
  JS_FreeValue(ctx, r);
  return ready;
}

int Script::setBuildings(const std::string& json) {
  JSContext* ctx = impl_->ctx;
  JSValue v = JS_ParseJSON(ctx, json.c_str(), json.size(), "buildings.json");
  check(ctx, v, "buildings.json");
  JSValue args[1] = {v};
  JSValue r = callMethod(ctx, impl_->game, "setBuildings", 1, args);
  int32_t n = 0;
  JS_ToInt32(ctx, &n, r);
  JS_FreeValue(ctx, r);
  return n;
}

int Script::setWater(const std::string& json) {
  JSContext* ctx = impl_->ctx;
  JSValue v = JS_ParseJSON(ctx, json.c_str(), json.size(), "water.json");
  check(ctx, v, "water.json");
  JSValue args[1] = {v};
  JSValue r = callMethod(ctx, impl_->game, "setWater", 1, args);
  int32_t n = 0;
  JS_ToInt32(ctx, &n, r);
  JS_FreeValue(ctx, r);
  return n;
}

int Script::setAirfield(const std::string& json) {
  JSContext* ctx = impl_->ctx;
  JSValue v = JS_ParseJSON(ctx, json.c_str(), json.size(), "airfield.json");
  check(ctx, v, "airfield.json");
  JSValue args[1] = {v};
  JSValue r = callMethod(ctx, impl_->game, "setAirfield", 1, args);
  int32_t n = 0;
  JS_ToInt32(ctx, &n, r);
  JS_FreeValue(ctx, r);
  return n;
}

int Script::createTrains(const std::string& railJson) {
  JSContext* ctx = impl_->ctx;
  JSValue rail = JS_ParseJSON(ctx, railJson.c_str(), railJson.size(), "railway-built.json");
  check(ctx, rail, "railway-built.json");
  JSValue args[2] = {rail, JS_NewCFunction(ctx, floorAtJs, "floorAt", 2)};
  JSValue r = callMethod(ctx, impl_->game, "createTrains", 2, args);
  int32_t n = 0;
  JS_ToInt32(ctx, &n, r);
  JS_FreeValue(ctx, r);
  return n;
}

void Script::setDecks(const std::string& decksJson) {
  JSContext* ctx = impl_->ctx;
  JSValue decks = JS_ParseJSON(ctx, decksJson.c_str(), decksJson.size(), "decks.json");
  check(ctx, decks, "decks.json");
  JS_FreeValue(ctx, callMethod(ctx, impl_->game, "setDecks", 1, &decks));
}

void Script::createTown(const std::string& roadsJson) {
  JSContext* ctx = impl_->ctx;
  JSValue roads = JS_ParseJSON(ctx, roadsJson.c_str(), roadsJson.size(), "roads-public.json");
  check(ctx, roads, "roads-public.json");
  auto wooded = [](JSContext* c, JSValueConst, int count, JSValueConst* values) -> JSValue {
    auto* self = static_cast<Script*>(JS_GetContextOpaque(c));
    double x=0, z=0;
    if (count<2 || JS_ToFloat64(c,&x,values[0]) || JS_ToFloat64(c,&z,values[1])) return JS_FALSE;
    return JS_NewBool(c,self->wooded && self->wooded(float(x),float(z),count > 2 && JS_ToBool(c,values[2])));
  };
  JSValue args[3] = {roads, JS_NewCFunction(ctx, floorAtJs, "floorAt", 2), JS_NewCFunction(ctx, wooded, "wooded", 2)};
  JS_FreeValue(ctx, impl_->town);
  impl_->town = callMethod(ctx, impl_->game, "createTown", 3, args);
}

std::vector<Script::Shape> Script::townShapes() {
  JSContext* ctx = impl_->ctx;
  JSValue r = callMethod(ctx, impl_->town, "shapes", 0, nullptr);
  std::vector<Shape> out;
  const int n = int(num(ctx, r, "length"));
  for (int k = 0; k < n; k++) {
    JSValue m = JS_GetPropertyUint32(ctx, r, uint32_t(k));
    out.push_back({readArrays(ctx, m), uint32_t(num(ctx, m, "hex")), float(num(ctx, m, "glow")), surfaceValue(ctx, m, "roughness", 1), surfaceValue(ctx, m, "metalness", 0), detailKind(ctx, m), num(ctx, m, "twoSided") > 0.5});
    JS_FreeValue(ctx, m);
  }
  JS_FreeValue(ctx, r);
  return out;
}

std::vector<Script::Instances> Script::stepTown(float x, float z, float dt, float minutes, float camX, float camZ, bool lampsOn) {
  JSContext* ctx = impl_->ctx;
  JSValue args[7] = {JS_NewFloat64(ctx, x), JS_NewFloat64(ctx, z), JS_NewFloat64(ctx, dt), JS_NewFloat64(ctx, minutes),
                     JS_NewFloat64(ctx, camX), JS_NewFloat64(ctx, camZ), JS_NewBool(ctx, lampsOn)};
  JSValue r = callMethod(ctx, impl_->town, "step", 7, args);
  std::vector<Instances> out;
  const int n = int(num(ctx, r, "length"));
  for (int k = 0; k < n; k++) {
    JSValue m = JS_GetPropertyUint32(ctx, r, uint32_t(k));
    out.push_back({typedArray<float>(ctx, m, "matrices"), typedArray<float>(ctx, m, "colours")});
    JS_FreeValue(ctx, m);
  }
  JS_FreeValue(ctx, r);
  return out;
}

std::string Script::loadingLine(float seconds, int start, const std::string& lang) {
  JSContext* ctx = impl_->ctx;
  JSValue args[3] = {JS_NewFloat64(ctx, seconds), JS_NewInt32(ctx, start), JS_NewString(ctx, lang.c_str())};
  JSValue r = callMethod(ctx, impl_->game, "loadingLine", 3, args);
  const char* s = JS_ToCString(ctx, r);
  std::string out = s ? s : "";
  JS_FreeCString(ctx, s);
  JS_FreeValue(ctx, r);
  return out;
}

std::vector<Script::Mark> Script::mapMarks() {
  JSValue r = callMethod(impl_->ctx, impl_->game, "mapMarks", 0, nullptr);
  const char* s = JS_ToCString(impl_->ctx, r);
  const nlohmann::json j = nlohmann::json::parse(s ? s : "[]");
  JS_FreeCString(impl_->ctx, s);
  JS_FreeValue(impl_->ctx, r);
  std::vector<Mark> out;
  out.reserve(j.size());
  for (const auto& m : j) out.push_back({m[0].get<float>(), m[1].get<float>(), m[3].get<float>(), m[2].get<uint32_t>(), m[4].get<std::string>(), m[5].get<std::string>()});
  return out;
}

Script::Crossing Script::crossingFrame(float t, float width) {
  JSValue args[2] = {JS_NewFloat64(impl_->ctx, t), JS_NewFloat64(impl_->ctx, width)};
  JSValue r = callMethod(impl_->ctx, impl_->game, "crossingFrame", 2, args);
  const char* s = JS_ToCString(impl_->ctx, r);
  const nlohmann::json j = nlohmann::json::parse(s ? s : "{}");
  JS_FreeCString(impl_->ctx, s);
  JS_FreeValue(impl_->ctx, r);
  Crossing c;
  c.black = j.value("black", 0.0f);
  c.scene = j.value("scene", 0.0f);
  c.go = j.value("go", false);
  c.dir = j.value("dir", 1.0f);
  c.since = j.value("since", 0.0f);
  c.text = j.value("text", "");
  for (const auto& v : j.value("clouds", nlohmann::json::array())) c.clouds.push_back(v.get<float>());
  return c;
}

void Script::waypointAt(float x, float z, float near) {
  JSValue args[3] = {JS_NewFloat64(impl_->ctx, x), JS_NewFloat64(impl_->ctx, z), JS_NewFloat64(impl_->ctx, near)};
  JS_FreeValue(impl_->ctx, callMethod(impl_->ctx, impl_->game, "waypointAt", 3, args));
}

void Script::castleAt(float x0, float z0, float x1, float z1) {
  JSValue args[4] = {JS_NewFloat64(impl_->ctx, x0), JS_NewFloat64(impl_->ctx, z0), JS_NewFloat64(impl_->ctx, x1), JS_NewFloat64(impl_->ctx, z1)};
  JS_FreeValue(impl_->ctx, callMethod(impl_->ctx, impl_->game, "castleAt", 4, args));
}

Script::Way Script::mapWay() {
  JSValue r = callMethod(impl_->ctx, impl_->game, "mapWay", 0, nullptr);
  const char* s = JS_ToCString(impl_->ctx, r);
  const nlohmann::json j = nlohmann::json::parse(s ? s : "{}");
  JS_FreeCString(impl_->ctx, s);
  JS_FreeValue(impl_->ctx, r);
  Way w;
  if (j.contains("at") && j["at"].is_array()) {
    w.set = true;
    w.x = j["at"][0].get<float>();
    w.z = j["at"][1].get<float>();
    for (const auto& v : j.value("route", nlohmann::json::array())) w.route.push_back(v.get<float>());
  }
  return w;
}

std::vector<Script::RoadLabel> Script::mapRoadLabels(float cx, float cz, float range, float size, float letter) {
  JSValue args[5] = {JS_NewFloat64(impl_->ctx, cx), JS_NewFloat64(impl_->ctx, cz), JS_NewFloat64(impl_->ctx, range), JS_NewFloat64(impl_->ctx, size), JS_NewFloat64(impl_->ctx, letter)};
  JSValue r = callMethod(impl_->ctx, impl_->game, "mapRoadLabels", 5, args);
  const char* s = JS_ToCString(impl_->ctx, r);
  const nlohmann::json j = nlohmann::json::parse(s ? s : "[]");
  JS_FreeCString(impl_->ctx, s);
  JS_FreeValue(impl_->ctx, r);
  std::vector<RoadLabel> out;
  for (const auto& l : j) out.push_back({l[0].get<std::string>(), l[4].get<std::string>(), l[1].get<float>(), l[2].get<float>(), l[3].get<float>()});
  return out;
}

std::string Script::loadSettings() {
  JSValue r = callMethod(impl_->ctx, impl_->game, "loadSettings", 0, nullptr);
  const char* s = JS_ToCString(impl_->ctx, r);
  const std::string out = s ? s : "en";
  JS_FreeCString(impl_->ctx, s);
  JS_FreeValue(impl_->ctx, r);
  return out;
}

void Script::regionStart(float& x, float& z) {
  JSValue r = callMethod(impl_->ctx, impl_->game, "regionStart", 0, nullptr);  // [x, z]
  x = float(num(impl_->ctx, r, "0"));
  z = float(num(impl_->ctx, r, "1"));
  JS_FreeValue(impl_->ctx, r);
}

bool Script::loadGame(float& x, float& z) {
  JSValue r = callMethod(impl_->ctx, impl_->game, "loadGame", 0, nullptr);
  const bool ok = JS_IsObject(r);  // [x, z], or null
  if (ok) {
    x = float(num(impl_->ctx, r, "0"));
    z = float(num(impl_->ctx, r, "1"));
  }
  JS_FreeValue(impl_->ctx, r);
  return ok;
}

std::vector<float> Script::soundFrame(float dt, bool paused, bool away) {
  JSContext* ctx = impl_->ctx;
  JSValue args[3] = {JS_NewFloat64(ctx, dt), JS_NewBool(ctx, paused), JS_NewBool(ctx, away)};
  JSValue r = callMethod(ctx, impl_->game, "soundFrame", 3, args);
  std::vector<float> out = typedArrayOf<float>(ctx, r);
  JS_FreeValue(ctx, r);
  return out;
}

bool Script::wantsConsole() {
  JSValue r = callMethod(impl_->ctx, impl_->game, "wantsConsole", 0, nullptr);
  const bool b = JS_ToBool(impl_->ctx, r);
  JS_FreeValue(impl_->ctx, r);
  return b;
}

std::string Script::command(const std::string& line, bool complete) {
  JSValue args[1] = {JS_NewStringLen(impl_->ctx, line.data(), line.size())};
  JSValue r = callMethod(impl_->ctx, impl_->game, complete ? "completeCommand" : "command", 1, args);
  const char* s = JS_ToCString(impl_->ctx, r);
  const std::string out = s ? s : "";
  JS_FreeCString(impl_->ctx, s);
  JS_FreeValue(impl_->ctx, r);
  return out;
}

void Script::saveGame() { JS_FreeValue(impl_->ctx, callMethod(impl_->ctx, impl_->game, "saveGame", 0, nullptr)); }

std::string Script::keymap() {
  JSValue r = callMethod(impl_->ctx, impl_->game, "keymap", 0, nullptr);
  const char* s = JS_ToCString(impl_->ctx, r);
  std::string out = s ? s : "[]";
  JS_FreeCString(impl_->ctx, s);
  JS_FreeValue(impl_->ctx, r);
  return out;
}

std::vector<Script::Board> Script::boards(float x, float z) {
  JSValue args[2] = {JS_NewFloat64(impl_->ctx, x), JS_NewFloat64(impl_->ctx, z)};
  JSValue r = callMethod(impl_->ctx, impl_->game, "boards", 2, args);
  const char* s = JS_ToCString(impl_->ctx, r);
  const nlohmann::json j = nlohmann::json::parse(s ? s : "[]");
  JS_FreeCString(impl_->ctx, s);
  JS_FreeValue(impl_->ctx, r);
  std::vector<Board> out;
  for (const auto& b : j) {
    Board bd{b[0].get<float>(), b[1].get<float>(), b[2].get<float>(), b[3].get<std::string>(), b[4].get<float>(), {}};
    for (const auto& row : b[5]) bd.rows.push_back({row[0].get<std::string>(), row[1].get<std::string>(), row[2].get<std::string>(), row[3].get<bool>()});
    out.push_back(std::move(bd));
  }
  return out;
}

void Script::face(float heading) {
  JSValue args[1] = {JS_NewFloat64(impl_->ctx, heading)};
  JS_FreeValue(impl_->ctx, callMethod(impl_->ctx, impl_->game, "face", 1, args));
}

void Script::teleport(float x, float z) {
  JSValue args[2] = {JS_NewFloat64(impl_->ctx, x), JS_NewFloat64(impl_->ctx, z)};
  JS_FreeValue(impl_->ctx, callMethod(impl_->ctx, impl_->game, "teleport", 2, args));
}

HudView Script::hud() {
  JSValue r = callMethod(impl_->ctx, impl_->game, "hud", 0, nullptr);
  const char* s = JS_ToCString(impl_->ctx, r);
  const nlohmann::json j = nlohmann::json::parse(s ? s : "{}");
  JS_FreeCString(impl_->ctx, s);
  JS_FreeValue(impl_->ctx, r);
  HudView h;
  h.scale = j.value("hudScale", 1.f);
  if (j.contains("flight")) {
    const auto& f = j["flight"];
    h.pitch = f.value("pitch",0.f);
    h.roll = f.value("roll",0.f);
    h.speed = f.value("speed","");
    h.altitude = f.value("altitude","");
    h.heading = f.value("heading","");
    h.climb = f.value("climb","");
    h.flightGear = f.value("gear","");
    h.flightStatus = f.value("status","");
    h.flightAlert = f.value("alert",false);
  }
  h.health = j.value("health", 100.0f);
  h.sanity = j.value("sanity", 100.0f);
  h.wanted = j.value("wanted", 0);
  h.maxWanted = j.value("maxWanted", 5);
  h.cash = j.value("cash", 0.0);
  h.weapon = j.value("weapon", "");
  h.word = j.value("word", "");
  h.cause = j.value("cause", "");
  h.waypoint = j.value("waypoint", "");
  return h;
}

void Script::createMenu(const std::string& about, const std::string& worlds) {
  JSValue args[2] = {JS_NewString(impl_->ctx, about.c_str()), JS_NewString(impl_->ctx, worlds.c_str())};
  JS_FreeValue(impl_->ctx, impl_->menu);
  impl_->menu = callMethod(impl_->ctx, impl_->game, "createMenu", 2, args);
}

float Script::turnPreview(float travel, float x, float y, float dt) {
  auto* ctx = impl_->ctx;
  JSValue args[] = {JS_NewFloat64(ctx, travel), JS_NewFloat64(ctx, x), JS_NewFloat64(ctx, y), JS_NewFloat64(ctx, dt)};
  JSValue result = callMethod(ctx, impl_->menu, "turn", 4, args);
  double zoom = 0;
  JS_ToFloat64(ctx, &zoom, result);
  JS_FreeValue(ctx, result);
  return float(zoom);
}

void Script::menuCommand(const std::string& name) {
  JSValue args[1] = {JS_NewString(impl_->ctx, name.c_str())};
  JS_FreeValue(impl_->ctx, callMethod(impl_->ctx, impl_->menu, "command", 1, args));
}

MenuView Script::menuView() {
  JSValue r = callMethod(impl_->ctx, impl_->menu, "view", 0, nullptr);
  const char* s = JS_ToCString(impl_->ctx, r);
  const nlohmann::json j = nlohmann::json::parse(s ? s : "{}");
  JS_FreeCString(impl_->ctx, s);
  JS_FreeValue(impl_->ctx, r);
  MenuView v;
  v.open = j.value("open", false);
  v.quit = j.value("quit", false);
  v.restart = j.value("restart", "");
  v.portrait = j.value("portrait", 0);
  v.portraitZoom = j.value("zoom", 0.f);
  v.h1 = j.value("h1", false);
  v.grid = j.value("grid", false);
  v.title = j.value("title", "");
  for (const auto& i : j.value("items", nlohmann::json::array())) {
    MenuView::Item it;
    it.kind = i.value("kind", "");
    it.text = i.value("text", "");
    it.wide = i.value("wide", false);
    it.done = i.value("done", false);
    it.focused = i.value("focused", false);
    it.at = i.value("at", -1.0f);
    v.items.push_back(std::move(it));
  }
  return v;
}

void Script::createSky() {
  JS_FreeValue(impl_->ctx, impl_->sky);
  impl_->sky = callMethod(impl_->ctx, impl_->game, "createSky", 0, nullptr);
}




Sky Script::tickSky(float dt) {
  JSContext* ctx = impl_->ctx;
  JSValue args[1] = {JS_NewFloat64(ctx, dt)};
  JSValue r = callMethod(ctx, impl_->sky, "tick", 1, args);
  Sky s;
  s.minutes = float(num(ctx, r, "minutes"));
  s.sunStrength = float(num(ctx, r, "sunStrength"));
  s.ambient = float(num(ctx, r, "ambient"));
  s.fog = float(num(ctx, r, "fog"));
  s.rain = float(num(ctx, r, "rain"));
  const double cover = num(ctx, r, "cover");
  s.cover = cover >= 0 && cover <= 1 ? float(cover) : s.rain;
  s.night = float(num(ctx, r, "night"));
  s.floodRise = float(num(ctx, r, "floodRise"));
  s.fogBeta = float(num(ctx, r, "fogBeta"));
  s.fogHeight = float(num(ctx, r, "fogHeight"));
  s.quake = float(num(ctx, r, "quake"));
  {
    JSValue l = JS_GetPropertyStr(ctx, r, "lightning");
    s.lightning = JS_ToBool(ctx, l);
    JS_FreeValue(ctx, l);
  }
  JSValue lamps = JS_GetPropertyStr(ctx, r, "lampsOn");
  s.lampsOn = JS_ToBool(ctx, lamps);
  JS_FreeValue(ctx, lamps);
  JSValue sun = JS_GetPropertyStr(ctx, r, "sun");
  s.sunX = float(num(ctx, sun, "x"));
  s.sunY = float(num(ctx, sun, "y"));
  s.sunZ = float(num(ctx, sun, "z"));
  JS_FreeValue(ctx, sun);
  s.time = str(ctx, r, "time");
  s.date = str(ctx, r, "date");
  s.weather = str(ctx, r, "weather");
  s.moon = str(ctx, r, "moon");
  JS_FreeValue(ctx, r);
  return s;
}

void Script::setTime(float minutes) {
  JSValue args[1] = {JS_NewFloat64(impl_->ctx, minutes)};
  JS_FreeValue(impl_->ctx, callMethod(impl_->ctx, impl_->sky, "setTime", 1, args));
}
