# devkitPro's Switch toolchain (libnx), with SDL2 and Mesa for OpenGL ES.
FROM devkitpro/devkita64:latest
RUN dkp-pacman -Syu --noconfirm --needed switch-sdl2 switch-zlib switch-mesa switch-libdrm_nouveau git >/dev/null || true
# QuickJS-ng links -ldl on Unix-like targets; the Switch has no dynamic loading and the core never
# calls it, so an empty library stands in for it
RUN /opt/devkitpro/devkitA64/bin/aarch64-none-elf-ar rcs /opt/devkitpro/portlibs/switch/lib/libdl.a
