# React Cloudflare D1 Starter Template

Domain language for designing, verifying, and operating applications built from this starter template.

## Language

**Base Template**:
The repository in its standalone state before binding to any real Cloudflare account, remote database, or deployment credentials. All verification must succeed offline in this state.
_Avoid_: Local mode, unconfigured repo, raw starter

**Connected Project**:
A downstream project created from the Base Template and bound to real Cloudflare resources for Staging and Production environments while preserving offline verification.
_Avoid_: Live project, deployed repo, remote mode

**Verification Gate**:
The deterministic offline check suite that must pass before any change is accepted in either a Base Template or a Connected Project.
_Avoid_: CI check, local test run, pre-commit check

**Deployment Preflight**:
The environment-specific check run only before remote deployment to confirm a Connected Project has replaced all placeholder bindings and required deployment configuration.
_Avoid_: Offline check, build check
