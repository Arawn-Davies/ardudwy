// Files by their paths as the game has them (UTF-8), for the platform's own file calls. Windows takes
// paths in wide characters (else in the system's code page, so a folder with a ï or a ŵ in its name isn't
// found); everywhere else a UTF-8 path is the path.
#pragma once
#include <cstdio>
#include <string>
#ifdef _WIN32
#include <filesystem>
#endif

#ifdef _WIN32
/** A path for std::ifstream, std::ofstream and std::filesystem. */
inline std::filesystem::path filePath(const std::string& utf8) { return std::filesystem::u8path(utf8); }
inline std::FILE* openFile(const std::string& utf8, const char* mode) {
  const std::wstring m(mode, mode + std::char_traits<char>::length(mode));
  return _wfopen(filePath(utf8).c_str(), m.c_str());
}
inline int removeFile(const std::string& utf8) { return _wremove(filePath(utf8).c_str()); }
inline int renameFile(const std::string& from, const std::string& to) { return _wrename(filePath(from).c_str(), filePath(to).c_str()); }
#else
inline const std::string& filePath(const std::string& utf8) { return utf8; }
inline std::FILE* openFile(const std::string& utf8, const char* mode) { return std::fopen(utf8.c_str(), mode); }
inline int removeFile(const std::string& utf8) { return std::remove(utf8.c_str()); }
inline int renameFile(const std::string& from, const std::string& to) { return std::rename(from.c_str(), to.c_str()); }
#endif
