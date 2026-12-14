# The native ports: one core (ports/core), one SDL2 shell (ports/sdl), packaged per platform.
#   desktop (Linux): ports/desktop/build.sh       Switch (.nro): ports/switch/build.sh
cmake_minimum_required(VERSION 3.16)
project(ardudwy_native C CXX)
set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
if(NOT CMAKE_BUILD_TYPE)
  set(CMAKE_BUILD_TYPE Release)
endif()

include(FetchContent)
FetchContent_Declare(glm GIT_REPOSITORY https://github.com/g-truc/glm.git GIT_TAG 1.0.1 GIT_SHALLOW TRUE)
FetchContent_Declare(quickjs GIT_REPOSITORY https://github.com/quickjs-ng/quickjs.git GIT_TAG v0.18.0 GIT_SHALLOW TRUE)
set(GLM_BUILD_TESTS OFF CACHE BOOL "" FORCE)
set(QJS_BUILD_EXAMPLES OFF CACHE BOOL "" FORCE)
set(BUILD_SHARED_LIBS OFF CACHE BOOL "" FORCE)
FetchContent_MakeAvailable(glm quickjs)

# Desktop OpenGL (core profile) on the desktops; OpenGL ES 3.0 on the Switch, and wherever it's turned off
# (to run through ANGLE). The renderer and its shaders are the same either way (core/src/gl.h).
if(NINTENDO_SWITCH)
  set(_desktop_gl OFF)
else()
  set(_desktop_gl ON)
endif()
option(ARDUDWY_DESKTOP_GL "Desktop OpenGL core profile (else OpenGL ES 3.0)" ${_desktop_gl})
if(ARDUDWY_DESKTOP_GL)
  set(GLAD_SOURCE core/third_party/glad/src/gl.c)
else()
  set(GLAD_SOURCE core/third_party/glad/src/gles2.c)
endif()

add_library(core STATIC
  core/src/app.cpp core/src/geometry.cpp core/src/map.cpp core/src/pack.cpp core/src/postfx.cpp core/src/render.cpp core/src/script.cpp core/src/splash.cpp core/src/text.cpp
  ${GLAD_SOURCE})
if(ARDUDWY_DESKTOP_GL)
  target_compile_definitions(core PUBLIC ARDUDWY_DESKTOP_GL)
endif()
target_include_directories(core PUBLIC core/src core/third_party core/third_party/glad/include)
find_package(Threads REQUIRED)
find_package(ZLIB REQUIRED)
target_link_libraries(core PUBLIC glm::glm qjs Threads::Threads ZLIB::ZLIB)

find_package(SDL2 REQUIRED)
add_executable(ardudwy sdl/main.cpp sdl/audio.cpp)
target_link_libraries(ardudwy PRIVATE core)
if(TARGET SDL2::SDL2)
  target_link_libraries(ardudwy PRIVATE SDL2::SDL2)
else()
  target_include_directories(ardudwy PRIVATE ${SDL2_INCLUDE_DIRS})
  target_link_libraries(ardudwy PRIVATE ${SDL2_LIBRARIES})
endif()

if(NINTENDO_SWITCH)
  # the logic bundle and the logo go inside the .nro (romfs:/); the world data is on the SD card
  target_link_libraries(ardudwy PRIVATE EGL glapi drm_nouveau)
  nx_generate_nacp(ardudwy.nacp NAME "Ardudwy" AUTHOR "Arawn-Davies" VERSION "0.1.0")
  nx_create_nro(ardudwy NACP ardudwy.nacp ICON ${CMAKE_CURRENT_SOURCE_DIR}/switch/icon.jpg ROMFS ${ROMFS_DIR})
endif()
