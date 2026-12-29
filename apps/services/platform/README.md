# platform · D12

Host inventory, previews, readiness and simulated lifecycle.

Dependencies include Local simulation PostgreSQL and a scoped login in isolated mode. 

Run `npm ci` once at the monorepo root. From this directory use `npm test`, `npm run build` and `npm start`. In another terminal use `npm run health` or `npm run metrics`. Stop this process with Ctrl-C. Use `npm run deploy -- DIGEST` to select a verified local artifact, `npm run start:release` to launch it and `npm run rollback` to restore the previous selection before restarting.

[Service operations and database boundaries](../../../docs/design/SERVICES.md)
