# Blinders extension releases

For each delivered extension update, bump `version` in `extensionVite/public/manifest.json` once. Use major.minor.patch with a patch bump for fixes and polish, a minor bump for new features, and a major bump for breaking changes. Reset lower components to zero. Keep the version unchanged for repeat builds, tests and documentation-only edits.

Build the updated extension, check that the built manifest and popup show the new version, and mention the version in the handoff. For unpacked installs, remind the user to reload Blinders at `chrome://extensions` and refresh open YouTube tabs.
