# Deployment boundary

No remote deployment is configured. `npm run dev` is a loopback-only development process with a simulator and generated local credentials.

Future Dell deployment should consume a reviewed source revision/artifact and environment-specific configuration, not a copy of the Mac `.env` or `.local` directory. Keep source/configuration templates on the Mac. Decide transport, artifact integrity, least-privilege identities, migration compatibility, private access and rollback after host validation. Stopping/rolling back an app must not restore a database blindly or remove persistent volumes.
