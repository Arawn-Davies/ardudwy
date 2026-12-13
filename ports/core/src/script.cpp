#include "script.h"

#include <cstdio>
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
std::vector<T> typedArray(JSContext* ctx, JSValueConst obj, const char* name) {
  std::vector<T> out;
  JSValue v = JS_GetPropertyStr(ctx, obj, name);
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
  JS_FreeValue(ctx, v);
  return out;
}

Arrays readArrays(JSContext* ctx, JSValueConst obj) {
  Arrays a;
  a.position = typedArray<float>(ctx, obj, "position");
  a.normal = typedArray<float>(ctx, obj, "normal");
  a.colour = typedArray<float>(ctx, obj, "colour");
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

}  // namespace

Script::Script(const std::string& source, std::function<float(float, float)> floor) : floorAt(std::move(floor)), impl_(new Impl) {
  impl_->rt = JS_NewRuntime();
  impl_->ctx = JS_NewContext(impl_->rt);
  JS_SetContextOpaque(impl_->ctx, this);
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
  JS_FreeValue(ctx, r);
  return v;
}

double Script::look(const std::string& name) {
  JSValue look = JS_GetPropertyStr(impl_->ctx, impl_->game, "look");
  const double v = num(impl_->ctx, look, name.c_str());
  JS_FreeValue(impl_->ctx, look);
  return v;
}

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


void Script::createSky() {
  JS_FreeValue(impl_->ctx, impl_->sky);
  impl_->sky = callMethod(impl_->ctx, impl_->game, "createSky", 0, nullptr);
}




namespace {

// readFile(path) for the JS side: the world's files, from the card (or the repository's public/)
JSValue readFileJs(JSContext* ctx, JSValueConst, int argc, JSValueConst* argv) {
  auto* self = static_cast<Script*>(JS_GetContextOpaque(ctx));
  if (argc < 1) return JS_UNDEFINED;
  const char* p = JS_ToCString(ctx, argv[0]);
  std::string path = self->root + (p ? p : "");
  JS_FreeCString(ctx, p);
  std::FILE* f = std::fopen(path.c_str(), "rb");
  if (!f) return JS_UNDEFINED;
  std::fseek(f, 0, SEEK_END);
  const long size = std::ftell(f);
  std::fseek(f, 0, SEEK_SET);
  std::vector<uint8_t> data(size > 0 ? size_t(size) : 0);
  const size_t got = data.empty() ? 0 : std::fread(data.data(), 1, data.size(), f);
  std::fclose(f);
  return JS_NewArrayBufferCopy(ctx, data.data(), got);
}

}  // namespace

void Script::startMirror(const std::string& r, float x, float z) {
  JSContext* ctx = impl_->ctx;
  root = r;
  JSValue args[3] = {JS_NewCFunction(ctx, readFileJs, "readFile", 1), JS_NewFloat64(ctx, x), JS_NewFloat64(ctx, z)};
  JS_FreeValue(ctx, impl_->world);
  impl_->world = callMethod(ctx, impl_->game, "createWorldMirror", 3, args);
}

void Script::pumpJobs() {
  JSContext* job = nullptr;
  for (int k = 0; k < 100000; k++) {
    const int r = JS_ExecutePendingJob(impl_->rt, &job);
    if (r == 0) break;
    if (r < 0) std::printf("js job: %s\n", exceptionText(job ? job : impl_->ctx).c_str());
  }
}

bool Script::mirrorReady() {
  JSValue r = callMethod(impl_->ctx, impl_->world, "ready", 0, nullptr);
  const bool ok = JS_ToBool(impl_->ctx, r);
  JS_FreeValue(impl_->ctx, r);
  return ok;
}

std::string Script::mirrorError() {
  JSValue r = callMethod(impl_->ctx, impl_->world, "error", 0, nullptr);
  const char* s = JS_ToCString(impl_->ctx, r);
  std::string out = s ? s : "";
  JS_FreeCString(impl_->ctx, s);
  JS_FreeValue(impl_->ctx, r);
  return out;
}

MirrorChanges Script::sync(float x, float z) {
  JSContext* ctx = impl_->ctx;
  JSValue args[2] = {JS_NewFloat64(ctx, x), JS_NewFloat64(ctx, z)};
  JSValue r = callMethod(ctx, impl_->world, "sync", 2, args);
  MirrorChanges out;
  auto ints = [&](const char* name, std::vector<int>& into) {
    JSValue a = JS_GetPropertyStr(ctx, r, name);
    const int n = int(num(ctx, a, "length"));
    for (int k = 0; k < n; k++) {
      JSValue v = JS_GetPropertyUint32(ctx, a, uint32_t(k));
      int32_t i = 0;
      JS_ToInt32(ctx, &i, v);
      into.push_back(i);
      JS_FreeValue(ctx, v);
    }
    JS_FreeValue(ctx, a);
  };
  ints("remove", out.remove);
  ints("show", out.show);
  ints("hide", out.hide);
  JSValue add = JS_GetPropertyStr(ctx, r, "add");
  const int n = int(num(ctx, add, "length"));
  out.add.reserve(size_t(n));
  for (int k = 0; k < n; k++) {
    JSValue m = JS_GetPropertyUint32(ctx, add, uint32_t(k));
    MirrorMesh mm;
    mm.id = int(num(ctx, m, "id"));
    mm.name = str(ctx, m, "name");
    mm.arrays = readArrays(ctx, m);
    const std::vector<float> mat = typedArray<float>(ctx, m, "matrix");
    for (int i = 0; i < 16; i++) mm.matrix[i] = i < int(mat.size()) ? mat[size_t(i)] : (i % 5 == 0 ? 1.f : 0.f);
    mm.hex = uint32_t(num(ctx, m, "hex"));
    mm.glow = float(num(ctx, m, "glow"));
    mm.instances = typedArray<float>(ctx, m, "instances");
    mm.tints = typedArray<float>(ctx, m, "tints");
    out.add.push_back(std::move(mm));
    JS_FreeValue(ctx, m);
  }
  JS_FreeValue(ctx, add);
  JS_FreeValue(ctx, r);
  return out;
}

std::vector<float> Script::floorGrid(float x0, float z0, int n, float step) {
  JSContext* ctx = impl_->ctx;
  JSValue args[4] = {JS_NewFloat64(ctx, x0), JS_NewFloat64(ctx, z0), JS_NewInt32(ctx, n), JS_NewFloat64(ctx, step)};
  JSValue r = callMethod(ctx, impl_->world, "floorGrid", 4, args);
  JSValue holder = JS_NewObject(ctx);
  JS_SetPropertyStr(ctx, holder, "g", r);  // (the holder now owns r)
  std::vector<float> out = typedArray<float>(ctx, holder, "g");
  JS_FreeValue(ctx, holder);
  return out;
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
  s.night = float(num(ctx, r, "night"));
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
