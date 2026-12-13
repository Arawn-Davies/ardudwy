#include "script.h"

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

void Script::createWorld(const std::string& buildingsJson, const std::vector<uint8_t>& trees, const std::vector<uint8_t>& bushes) {
  JSContext* ctx = impl_->ctx;
  JSValue b = JS_ParseJSON(ctx, buildingsJson.c_str(), buildingsJson.size(), "buildings.json");
  check(ctx, b, "buildings.json");
  JSValue args[4] = {b, JS_NewArrayBufferCopy(ctx, trees.data(), trees.size()), JS_NewArrayBufferCopy(ctx, bushes.data(), bushes.size()),
                     JS_NewCFunction(ctx, floorAtJs, "floorAt", 2)};
  JS_FreeValue(ctx, impl_->world);
  impl_->world = callMethod(ctx, impl_->game, "createWorld", 4, args);
}

void Script::createSky() {
  JS_FreeValue(impl_->ctx, impl_->sky);
  impl_->sky = callMethod(impl_->ctx, impl_->game, "createSky", 0, nullptr);
}

BuildingParts Script::buildingsIn(float x0, float z0, float x1, float z1) {
  JSContext* ctx = impl_->ctx;
  JSValue args[4] = {JS_NewFloat64(ctx, x0), JS_NewFloat64(ctx, z0), JS_NewFloat64(ctx, x1), JS_NewFloat64(ctx, z1)};
  JSValue r = callMethod(ctx, impl_->world, "buildingsIn", 4, args);
  BuildingParts p;
  const char* names[5] = {"walls", "roofs", "glass", "frames", "doors"};
  Arrays* parts[5] = {&p.walls, &p.roofs, &p.glass, &p.frames, &p.doors};
  for (int k = 0; k < 5; k++) {
    JSValue part = JS_GetPropertyStr(ctx, r, names[k]);
    *parts[k] = readArrays(ctx, part);
    JS_FreeValue(ctx, part);
  }
  JS_FreeValue(ctx, r);
  return p;
}

Arrays Script::plantShape(const std::string& kind, bool high) {
  JSContext* ctx = impl_->ctx;
  JSValue args[2] = {JS_NewString(ctx, kind.c_str()), JS_NewBool(ctx, high)};
  JSValue r = callMethod(ctx, impl_->game, "plantShape", 2, args);
  Arrays a = readArrays(ctx, r);
  JS_FreeValue(ctx, r);
  return a;
}

Plants Script::plantsIn(const std::string& kind, float x0, float z0, float x1, float z1) {
  JSContext* ctx = impl_->ctx;
  JSValue args[5] = {JS_NewString(ctx, kind.c_str()), JS_NewFloat64(ctx, x0), JS_NewFloat64(ctx, z0), JS_NewFloat64(ctx, x1), JS_NewFloat64(ctx, z1)};
  JSValue r = callMethod(ctx, impl_->world, "plantsIn", 5, args);
  Plants p;
  p.count = int(num(ctx, r, "count"));
  p.matrices = typedArray<float>(ctx, r, "matrices");
  p.colours = typedArray<float>(ctx, r, "colours");
  JS_FreeValue(ctx, r);
  return p;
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
