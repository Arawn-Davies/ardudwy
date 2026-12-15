# Licences of what the Mac app bundles

When `ports/desktop/angle.sh` has fetched ANGLE, `ports/desktop/native.sh` puts these in
`Ardudwy.app/Contents/Resources/licences/`:

- `ANGLE-LICENSE.txt`: ANGLE (libEGL.dylib, libGLESv2.dylib), BSD 3-clause, from
  https://chromium.googlesource.com/angle/angle/+/refs/heads/main/LICENSE
- `MPL-2.0.txt`: libmozglue.dylib, which Mozilla's ANGLE build links against, under the Mozilla Public
  License 2.0, from https://www.mozilla.org/media/MPL/2.0/index.txt. It's Mozilla's unmodified library, as
  shipped in Firefox. Its source is at https://hg.mozilla.org/ (mozglue/).
