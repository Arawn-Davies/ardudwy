#include "script.h"

#include <stdexcept>

#include "quickjs.h"

struct Script::Impl {
  JSRuntime* rt = nullptr;
  JSContext* ctx = nullptr;
  JSValue game = JS_UNDEFINED;
  JSValue player = JS_UNDEFINED;
  JSValue stepFn = JS_UNDEFINED;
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
