# frontend · D04

Allowlisted console assets.

Dependencies include Static console assets. 

Run `npm ci` once at the monorepo root. From this directory use `npm test`, `npm run build` and `npm start`. In another terminal use `npm run health` or `npm run metrics`. Stop this process with Ctrl-C. Use `npm run deploy -- DIGEST` to select a verified local artifact, `npm run start:release` to launch it and `npm run rollback` to restore the previous selection before restarting.

[Service operations and database boundaries](../../../docs/design/SERVICES.md)
