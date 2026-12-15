// OpenGL, loaded through the platform (SDL) on every port. Two front doors to one renderer: OpenGL ES 3.0
// (the Switch through Mesa, and anything through ANGLE) and desktop OpenGL core (3.3 or later; macOS gives
// 4.1), chosen at build time by ARDUDWY_DESKTOP_GL. The shaders have one source each and
// take their first lines from shaderHeader(), so they compile for either.
#pragma once
#ifdef ARDUDWY_DESKTOP_GL
#include <glad/gl.h>
#else
#include <glad/gles2.h>
#endif

/** A shader's first lines for this build's GL: its version, and (on ES) the float precision; INSTANCED
 * defined when asked, and LOOKS where the world's photos and surface detail are drawn (ARDUDWY_LOOKS: not the
 * Switch, whose shaders leave that code out). Put in front of every shader's source. */
#ifdef ARDUDWY_LOOKS
#define ARDUDWY_LOOKS_LINE "#define LOOKS 1\n"
#else
#define ARDUDWY_LOOKS_LINE ""
#endif
inline const char* shaderHeader(bool instanced = false) {
#ifdef ARDUDWY_DESKTOP_GL
  return instanced ? "#version 330 core\n" ARDUDWY_LOOKS_LINE "#define INSTANCED 1\n" : "#version 330 core\n" ARDUDWY_LOOKS_LINE;  // (3.3: all they need)
#else
  return instanced ? "#version 300 es\nprecision highp float;\n" ARDUDWY_LOOKS_LINE "#define INSTANCED 1\n" : "#version 300 es\nprecision highp float;\n" ARDUDWY_LOOKS_LINE;
#endif
}
