# qa · D18

API method and path parity across specifications.

Dependencies include Local checkout files and private report socket. Use `npm run report` while running to read the private report.

Run `npm ci` once at the monorepo root. From this directory use `npm test`, `npm run build` and `npm start`. In another terminal use `npm run health` or `npm run metrics`. Stop this process with Ctrl-C. Use `npm run deploy -- DIGEST` to select a verified local artifact, `npm run start:release` to launch it and `npm run rollback` to restore the previous selection before restarting.

[Service operations and database boundaries](../../../docs/design/SERVICES.md)
