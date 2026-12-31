# Added licence texts

The Docker image has the licence text of every npm package it ships, in `/app/THIRD-PARTY-LICENCES.txt`. `tools/docker/licences.ts` collects them from the packages. The files here are for packages that come without their licence text, or that contain other software without its text.

- A file is named after the package and its version, with `__` for the `/`: `@scope__name@1.2.3.txt`.
- The image doesn't build if a package has no text in its main folder or here, or if a file here is for a version that isn't used. After updating a package, check that its licence is still the same, get the texts of the new version, and rename the file.
- The texts are copied from each project's own repository at the version used. `@img__sharp-libvips-linux-x64` has one for each library in the table at its start. `verovio` has them for the software and fonts in the tables after the GPL.
