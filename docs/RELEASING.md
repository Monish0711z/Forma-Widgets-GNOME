# Preparing a GitHub update

Forma Studio checks the latest stable GitHub release. A commit or a tag alone is not an update: the release must contain the tested extension ZIP.

1. Increment the integer `version` and matching `version-name` in `metadata.json`. Use a number greater than the previous release and list only supported GNOME Shell versions.
2. Run `bash qa/check.sh` and test the resulting build on supported systems. Review the archive and release notes for personal information and unintended files.
3. Run `bash build.sh`. Upload `dist/forma-widgets@forma.desktop.shell-extension.zip` as an asset of a stable GitHub release tagged `v` followed by that same integer, for example `v43`. Do not substitute GitHub's automatically generated source archive.
4. Check that the release asset has a SHA-256 digest in the GitHub release API. Studio requires this digest to verify download integrity. It is supplied by the same release service, so it is not an independent signature or security audit.
5. Test discovery and installation from an older GitHub-installed version in an isolated session before announcing the release.

Studio checks the selected archive's extension UUID, version and GNOME Shell compatibility before invoking `gnome-extensions install --force`. Studio saves a backup before replacing the extension and attempts to restore it if installation fails. This updates the extension, not the source checkout or launcher assets. Source installations run `activate.py` to mark themselves for GitHub updates; installations without a matching marker are not updated by Studio. A local marker is a safeguard rather than definitive proof of installation origin.
