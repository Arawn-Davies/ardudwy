# The native ports: one core (ports/core), one SDL2 shell (ports/sdl), packaged per platform.
#   desktop (Linux): ports/desktop/build.sh       Switch (.nro): ports/switch/build.sh
cmake_minimum_required(VERSION 3.16)
# macOS: runs on 11 (Big Sur) and later, whatever the building Mac's version (else it needs that one)
if(NOT CMAKE_OSX_DEPLOYMENT_TARGET)
  set(CMAKE_OSX_DEPLOYMENT_TARGET 11.0 CACHE STRING "The oldest macOS the app runs on" FORCE)
endif()
project(annwn_native C CXX)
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
  core/src/app.cpp core/src/body.cpp core/src/geometry.cpp core/src/looks.cpp core/src/map.cpp core/src/mapshapes.cpp core/src/mixer.cpp core/src/pack.cpp core/src/postfx.cpp core/src/render.cpp core/src/script.cpp core/src/splash.cpp core/src/text.cpp
  ${GLAD_SOURCE})
if(ARDUDWY_DESKTOP_GL)
  target_compile_definitions(core PUBLIC ARDUDWY_DESKTOP_GL)
endif()
# the web game's materials (photos and surface detail: src/world/materials.ts) drawn natively; the Switch
# keeps its plain look until its quality setting can turn them down
if(NINTENDO_SWITCH)
  set(_looks OFF)
else()
  set(_looks ON)
endif()
option(ARDUDWY_LOOKS "Draw the world's photos and surface detail" ${_looks})
if(ARDUDWY_LOOKS)
  target_compile_definitions(core PUBLIC ARDUDWY_LOOKS)
endif()
target_include_directories(core PUBLIC core/src core/third_party core/third_party/glad/include)
find_package(Threads REQUIRED)
find_package(ZLIB REQUIRED)
target_link_libraries(core PUBLIC glm::glm qjs Threads::Threads ZLIB::ZLIB)

# SDL2: built from source and linked in on the desktops people download it for (macOS, Windows), so the
# app needs nothing installed; the system's elsewhere (Linux, the Switch's devkitPro)
if(APPLE OR WIN32)
  set(_bundled_sdl ON)
else()
  set(_bundled_sdl OFF)
endif()
option(ARDUDWY_BUNDLED_SDL "Build SDL2 from source and link it in (else the system's)" ${_bundled_sdl})
if(ARDUDWY_BUNDLED_SDL)
  set(CMAKE_POLICY_VERSION_MINIMUM 3.5)  # (SDL2's own CMake predates CMake 4's minimum)
  FetchContent_Declare(SDL2 GIT_REPOSITORY https://github.com/libsdl-org/SDL.git GIT_TAG release-2.30.9 GIT_SHALLOW TRUE)
  set(SDL_SHARED OFF CACHE BOOL "" FORCE)
  set(SDL_STATIC ON CACHE BOOL "" FORCE)
  set(SDL_TEST OFF CACHE BOOL "" FORCE)
  FetchContent_MakeAvailable(SDL2)
else()
  find_package(SDL2 REQUIRED)
endif()

# The program: on macOS an app bundle (Annwn.app), on Windows a windowed program (no console); its data
# (the logic bundle, the font, the logo, the sounds and the world) goes beside it: see the install rules.
add_executable(ardudwy MACOSX_BUNDLE WIN32 sdl/main.cpp sdl/audio.cpp)
target_link_libraries(ardudwy PRIVATE core)
if(ARDUDWY_BUNDLED_SDL)
  if(TARGET SDL2::SDL2main)
    target_link_libraries(ardudwy PRIVATE SDL2::SDL2main)
  endif()
  target_link_libraries(ardudwy PRIVATE SDL2::SDL2-static)
elseif(TARGET SDL2::SDL2)
  target_link_libraries(ardudwy PRIVATE SDL2::SDL2)
else()
  target_include_directories(ardudwy PRIVATE ${SDL2_INCLUDE_DIRS})
  target_link_libraries(ardudwy PRIVATE ${SDL2_LIBRARIES})
endif()
if(APPLE)
  set(app_icon "${CMAKE_CURRENT_BINARY_DIR}/Annwn.icns")
  set(icon_script "${CMAKE_CURRENT_SOURCE_DIR}/desktop/icon.sh")
  set(icon_source "${CMAKE_CURRENT_SOURCE_DIR}/../public/logo.png")
  add_custom_command(OUTPUT "${app_icon}"
    COMMAND /bin/sh "${icon_script}" "${icon_source}" "${app_icon}"
    DEPENDS "${icon_script}" "${icon_source}" VERBATIM)
  set_source_files_properties("${app_icon}" PROPERTIES MACOSX_PACKAGE_LOCATION Resources)
  target_sources(ardudwy PRIVATE "${app_icon}")
  # (and libraries inside the app, ANGLE's, found in its Frameworks)
  set_target_properties(ardudwy PROPERTIES OUTPUT_NAME Annwn MACOSX_BUNDLE_INFO_PLIST ${CMAKE_CURRENT_SOURCE_DIR}/desktop/Info.plist
    BUILD_RPATH "@executable_path/../Frameworks" INSTALL_RPATH "@executable_path/../Frameworks")
endif()

# `cmake --install BUILD --component game --prefix OUT` lays out a playable copy (only the game: not the
# libraries' own install rules): OUT/Annwn.app (macOS: the data in its
# Contents/Resources) or OUT/Annwn/ (elsewhere: the data beside the program). The world isn't included
# (it's large, and baked on the machine that packages it: ports/desktop/package.sh adds it).
if(NOT NINTENDO_SWITCH)
  if(APPLE)
    install(TARGETS ardudwy BUNDLE DESTINATION . COMPONENT game)
    set(ARDUDWY_DATA_DIR Annwn.app/Contents/Resources)
  else()
    set_target_properties(ardudwy PROPERTIES OUTPUT_NAME Annwn)
    install(TARGETS ardudwy RUNTIME DESTINATION Annwn COMPONENT game)
    set(ARDUDWY_DATA_DIR Annwn)
  endif()
  install(FILES ${CMAKE_CURRENT_SOURCE_DIR}/build/logic.js ${CMAKE_CURRENT_SOURCE_DIR}/core/assets/DejaVuSans-Bold.ttf
          ${CMAKE_CURRENT_SOURCE_DIR}/../public/logo.png DESTINATION ${ARDUDWY_DATA_DIR} COMPONENT game)
  install(DIRECTORY ${CMAKE_CURRENT_SOURCE_DIR}/../LICENSES DESTINATION ${ARDUDWY_DATA_DIR} COMPONENT game)
  install(DIRECTORY ${CMAKE_CURRENT_SOURCE_DIR}/build/sounds DESTINATION ${ARDUDWY_DATA_DIR} COMPONENT game)
  install(FILES ${CMAKE_CURRENT_SOURCE_DIR}/views.json DESTINATION ${ARDUDWY_DATA_DIR} COMPONENT game)  # the bench's reference views
  if(APPLE)
    install(PROGRAMS ${CMAKE_CURRENT_SOURCE_DIR}/desktop/bench.command DESTINATION . COMPONENT game)  # beside the app: double-click to bench
  endif()
endif()

if(NINTENDO_SWITCH)
  # the logic bundle and the logo go inside the .nro (romfs:/); the world data is on the SD card
  target_link_libraries(ardudwy PRIVATE EGL glapi drm_nouveau)
  nx_generate_nacp(ardudwy.nacp NAME "Annwn" AUTHOR "Arawn-Davies" VERSION "0.1.0")
  nx_create_nro(ardudwy NACP ardudwy.nacp ICON ${CMAKE_CURRENT_SOURCE_DIR}/switch/icon.jpg ROMFS ${ROMFS_DIR})
endif()
