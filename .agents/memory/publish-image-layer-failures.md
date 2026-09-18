---
name: Publish image-layer failures
description: How to distinguish a publish-service failure after successful artifact builds from an application build or startup failure.
---

If a publishing build completes every artifact build and then stops while pushing container/image layers, inspect the final error before classifying it. With no explicit size, integrity, or configuration error, treat it as a publishing-service failure. If the tail says the image exceeds 8 GiB, reduce duplicated Nix tooling before retrying. The current live deployment remains the last successful build.

**Why:** application code has already passed the build phase, but an explicit image-size limit is actionable. Large CLI tools installed both through Nix and the language package manager can push the final layered image over the limit.

**How to apply:** compare the failed build tail with the latest successful build. For an 8 GiB error, remove only redundant Nix copies after confirming the project-local command still works. For a layer push with no actionable error, retry Publish and escalate with the failed build identifier if it repeats.