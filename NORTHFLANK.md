# openGym on Northflank Sandbox

Use a fresh Sandbox project. Check that the service and database both show $0 before provisioning. Stop if a paid plan is required. Northflank may require payment verification.

1. Create one Sandbox PostgreSQL add-on with public access disabled.
2. Create one combined service from shreysandarbha/openGym on branch `deploy/northflank`. Select Dockerfile, repository root context and `Dockerfile.northflank`. Use one Sandbox replica and a recreate deployment (stop the old instance before starting the next). Disable autoscaling.
3. Publish HTTP port 3000 with Northflank HTTPS. Use the generated public URL for the origin. If the URL appears only after saving, configure the variables below and redeploy. The app deliberately refuses to start with missing configuration.
4. Set these runtime variables. Keep secrets out of the build and Git.
   - `DATABASE_URL` — link the database's internal PostgreSQL connection URI via a secret group, aliasing the connection string to this name.
   - `ORIGIN` — exact public HTTPS origin without a trailing slash or path. Keep the hostname stable for passkeys.
   - `BOOTSTRAP_CODE` — secret generated on your Mac with `openssl rand -hex 16`.
5. Deploy and check `/api/health` for HTTP 200. Open the site, select Create new profile, choose Coach and enter the bootstrap code as the invite. Save the passkey. The first profile gets admin access. Remove the bootstrap secret and redeploy after registration.
6. Sign in again and check a saved workout. Generate individual signup invitations in Admin. After signup, members connect separately using the Coach screen's coach code.

This starts with an empty database. Existing local profiles and keys are excluded. Replace any keys previously committed to Git on installations that use them. Keep encrypted database backups. The database contains private measurements, photos, sessions' signing material and push keys. Monitor storage and keep the pilot small. Each user's sync request is limited to 5 MiB. Accounts are cached in one process and passkey challenges are held in memory. A restart interrupts pending sign-ins.
