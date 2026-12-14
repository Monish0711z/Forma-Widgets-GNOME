# Security and Privacy Review

**Reviewed:** 2026-12-14  
**Repository:** `Monish0711z/Forma-Widgets-GNOME`  
**Branch and revision:** `main` at `0f03959ee9bd22c93177ae4c70f5b03a427dc0aa`

## Summary

One low-severity privacy exposure was identified in historical Git content. No credentials, access tokens, private contact details, or malicious content were found in the reviewed repository state.

| Severity | Location | Finding | Confidence |
|---|---|---|---|
| Low | Historical `docs/screenshots/dashboard.png`, commit `03135eddc51bab68aa7881834de271c7fda4b7ec` | Embedded image metadata includes a capture timestamp and timezone (`2026-12-14T15:40:29+0530`). This can disclose the creator's timezone and activity timing, but not a precise location. The current screenshot was cleaned in commit `14df42c903dea0cfdbffc8b6d7435e830630ef13`; the earlier blob remains available in Git history. | 10/10 |

If this disclosure is unwanted, removing the old image blobs requires rewriting Git history and force-pushing. Rewritten history cannot remove copies already present in forks, clones, or caches.

## Other observations

- The README discloses that weather city searches and coordinates are sent to Open-Meteo, and track metadata is sent to LRCLIB for lyrics. No undisclosed telemetry or device/IP geolocation was identified in the reviewed code.
- Commit attribution uses the public GitHub handle and a GitHub noreply address; no personal email was found.
- A demo screenshot includes third-party album artwork and a lyric excerpt. Rights could not be verified; this is an unconfirmed rights concern, not a finding of infringement.

## Scope and limitations

The review covered the default branch and all 14 commits available at the time, including recent changes, tracked scripts, schema, relevant data-service code, README, and screenshots. It did not cover other branches, forks, or external copies. This is a point-in-time review, not a guarantee that every possible privacy or security issue is absent.
