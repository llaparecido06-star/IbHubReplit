---
name: Publish image-layer failures
description: How to distinguish a publish-service failure after successful artifact builds from an application build or startup failure.
---

If a publishing build completes every artifact build and then stops while pushing container/image layers, with no compile error, missing module, process exit, or health-check message, classify it as a publishing-service failure rather than a code failure. The current live deployment remains the last successful build.

**Why:** the application code has already passed the build phase; changing dependencies or startup routes cannot repair a failure that occurs before the image manifest and VM are created.

**How to apply:** compare the failed build tail with the latest successful build, ask the user to retry Publish, and escalate to Replit support with the failed build identifier if the same image-push stage fails again.