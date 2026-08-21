---
name: Market AI restart access state
description: How the web UI distinguishes a real Market AI denial from a temporary API restart.
---

Treat an unsuccessful Market AI access check as a temporary service-unavailable state unless the server explicitly returns an authorization denial.

**Why:** an API restart can briefly return a gateway/server error; rendering the launch-only screen in that case falsely tells an already-authorized user that the product is unavailable.

**How to apply:** retain confirmed access through transient failures, retry promptly without HTTP cache, and show a reconnection state only until the access endpoint responds again.