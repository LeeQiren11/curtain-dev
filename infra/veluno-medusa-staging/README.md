# Veluno Medusa staging

This branch deploys the pinned Medusa B2B backend to the isolated Cloudflare staging Worker.

The workflow reads deployment credentials from the staging environment and verifies that the Worker already has an encrypted database connection. No production routes are configured.
