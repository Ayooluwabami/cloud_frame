# Offline host readiness • 28 December 2026

The Mac is authoritative. The local operator report separates registration, past clock success, current cross-device comparison, SSH, certificate readiness, registry binding, online status and scheduling. The current offline release locks the SSH and certificate readiness flags false and rejects host CLI pair and listen actions. Removal needs a separately reviewed live admission path. No timer or report grants permission. A registered host is outside the simulation pool.

## Evidence

Offline check writes .local/pairing/HOST_UUID/preflight.json. The optional local review.json is historical operator evidence only. Do not put credentials in either file. GET /v1/hosts/{hostId}/readiness returns a restricted summary. An automatic sync in the last 20 observations is historical evidence. It does not extend the five-minute window. Photo and relay are diagnostics only. Recheck both time sources and require a new manual comparison with worst absolute bound below 5,000 ms and age below 300,000 ms immediately before any approved attempt.

## SSH

Verify Mac public key through an independent trusted channel. Never accept an unverified first connection. Check both allowed and denied source cases under effective sshd configuration before approval. Use a dedicated non-admin account, source-restricted public key, explicit destination and MaxSessions 0. Disable agent, X11, remote, socket, tunnel and other forwarding. Require strict alias pin, dedicated known-hosts, IdentitiesOnly, no password or keyboard login, no sessions, no multiplexed connection reuse and one loopback local forward. Never authorize the console or database. The server limits the destination. The Windows client must separately enforce the local bind address. See [OpenSSH server directives](https://man.openbsd.org/sshd_config).

An encrypted identity cannot prompt for a passphrase in BatchMode. Before any future approved run, verify the agent supports a bounded lifetime and user confirmation. Use a dedicated short-lived agent, unlock locally outside chat, inspect the selected fingerprint, remove only that identity after the test and verify removal. Stop if agent persistence or confirmation is unresolved.

## Certificate gates

Review decoded requests for exact subject, one URI SAN, algorithm, digest, digital signature usage and only client authentication. Verify actual PKCS#10 proof of possession, provider and non-exportability separately before signing. No request is approved by the field checker. For a future leaf, verify role-specific trust anchors and intermediates offline, validity, correct EKU, exact identity and independent fingerprint. The offline validator requires P-256 and a local issuer CRL for each role. Require a current issuer revocation decision for both roles and a tested rejection path before live use. Registry revocation immediately clears binding and latest sample. It does not revoke a CA-issued credential.

Server must have serverAuth only, IP SAN 127.0.0.1, matching protected private key, trusted chain independently verified on Windows and recorded expiry. Renew both roles at least seven days early. Reject expired or not-yet-valid credentials. Recheck replacement identity and trust, change binding under approval and retire old credentials with audit evidence.

## Future trial, separately authorised only

Review admission code before enabling anything. Verify source address, client bind and pin, negative forwarding cases, certificate profile and approval, fresh clock and rollback. One supervised POST to loopback 4311 only. No watch mode or persistent service. Require mTLS authorization, exact registry fingerprint and host, canonical UTC within ±60 seconds and a genuine Boolean true acknowledgement. An identical retry does not refresh last seen. Reject altered duplicate IDs and stale order. Inspect exactly one audit entry and confirm scheduling remains false. Stop tunnel and receiver, remove temporary access, unload the dedicated identity and verify ports, binding and audit record. Preserve unrelated SSH configuration. On failure stop without retrying automatically.

## ECDSA compatibility review · 28 December 2026

The offline preflight checks the Mac TLS signature scheme and verifies an existing bundled public P-256 signature in memory. A successful result does not verify the proposed CA or exercise a network handshake. The active metadata check accepts only prime256v1 with SHA-256, digital signature only, clientAuth only and the exact host subject and URI. Production admission remains blocked.

The operator readiness API compares the last reviewed Windows script SHA-256 with the current Mac source. Only historical capability flags and match status are displayed. Recheck after each update. The Dell advertises P-256 in the platform provider and accepted TPM parameters. Its agent selects by thumbprint without a hardcoded RSA requirement. Signing, actual key access, Schannel certificate selection and mutual authentication are untested. Do not infer approval to generate a key or request.

Windows PowerShell 5.1 accepted only Boolean true in the isolated Mac acknowledgement expression. False, a string, 1, null and a missing property were rejected. The older installed script accepts coercible values. Before any live test, separately approve agent replacement, verify the checksum and repeat this regression check. Do not use the old CSR or switch to a software provider.

## Replacement request review

Only the Windows current user may hold the new TPM key. One P-256 request has been requested. Do not duplicate it, fall back to software, or use the old RSA request. Windows must independently confirm the platform provider, non-exportability and public key match. A PKCS#10 signature proves control of a key, not its hardware provenance.

For an existing public request, store only the public DER as .local/pairing/HOST_UUID/replacement.der. Obtain its SHA-256 independently from Windows. Run `npm run pairing -- verify-csr HOST_UUID DER_SHA256` using Python 3 with cryptography (tested locally with 49.0.0). Then refresh `npm run pairing -- check HOST_UUID`. The verifier reads a single DER request, verifies the signature and P-256 profile, exact registered name and URI, and restricted usage. It never submits or issues anything. Keep the local receipt and request outside Git. An invalid digest or different label invalidates displayed verification. A verified request does not imply a certificate, active trust, approved signing, pairing or scheduling. The issued-leaf policy now requires P-256. The existing verified request must not be regenerated.

## CA and SSH preparation • review only

From the repository root use `npm run pairing -- prepare HOST_UUID` to render local examples and `python3 scripts/check-offline-policy.py HOST_UUID` to check them. The client request example is reference material only. No additional key or request is needed. The policy checker reads extension values and evaluates SSH configuration offline. It cannot certify an actual issuer or account.

### Proposed pilot trust model

Use two independent offline P-256 roots with path length zero for this single-host pilot. The client root is trusted only for authenticating Windows to the receiver. The server root authenticates the loopback server to Windows. Use distinct names and keys. The [extension file](../infra/telemetry-ca.cnf.example) deliberately contains no signing command or private material. Require a separate issuance decision, protected offline key custody, verified recovery and independent public root fingerprint checks. Never copy request extensions wholesale. Before scaling, review an intermediate CA design and update verification together.

For future validation only, .local/host-tls/ expects each role (client or server) to have ROLE.pem, ROLE-ca.pem, ROLE-ca.sha256 (independently verified lowercase SHA-256 of root DER), and ROLE-crl.pem (current issuing CA CRL). Only the Mac server may have server-key.pem with owner-only access. Never transfer the Windows private key. The validator requires direct issuer verification, restricted purpose, ECDSA SHA-256 signatures, a P-256 leaf and a 30-day lifetime ceiling. Client validation rechecks the public request and compares SPKI digests. Server identity is exclusively the loopback IP. Use a unique positive serial, track issuance and expiry, renew at least seven days early and verify revocation and negative cases before any receiver use. Refresh CRLs ahead of nextUpdate and after any incident. Live enforcement remains disabled and untested.

### Restricted account proposal

The [server draft](../apps/host-agent/preflight/sshd-match.example) uses 192.0.2.10/32 as a documentation address only. Do not deploy it. After separate approval substitute the confirmed source as seen by the Mac, deny all others, use a dedicated non-admin account and a root-managed key file outside the user's home. Independently verify the client key and restrict its entry by source and destination. Verify the integrated effective configuration for both permitted and denied sources including earlier Match blocks. No shell, commands, SFTP, forwarding to 4310 or database access. The [client draft](../apps/host-agent/preflight/tunnel.conf.example) must be evaluated again on Windows before use. The existing Mac SSH service is outside this draft. No change to existing accounts or listeners is implied.

## Mac protected CA key custody

The current stage is keys only. The two independent P-256 key references live under the Mac user's Library/Application Support/CloudFrame/CA-v1, outside the project, with directory mode 0700 and files 0600. Creation requests user presence for private-key use. The references are bound to the original Secure Enclave. Never transfer them, commit them, or rely on a copied reference as a portable backup. Loss of the Mac or the references requires a new key ceremony and independent trust redistribution. Review that risk before establishing trust.

Use the compiled local helper's read-only mode to compare public records without signing anything.

    .local/prepare-ca --check | cmp - .local/ca-public/keys.json

If the helper needs rebuilding, compile scripts/prepare-ca-macos.swift with swiftc. Do not rerun preparation to repair missing references. Investigate any missing or different key before proceeding. Public SPKI hashes identify keys, not certificates. No root or leaf exists at this stage. The validator checks the issuer against its prepared role key as well as a separate future certificate fingerprint. No permission to sign, mint a root, issue a leaf or distribute trust is implied.

The locked-account installer is specific to macOS. It installs the deny-all policy before creating the hidden non-admin identity, uses an empty root-controlled key file and disables shell sessions. It requires administrator approval. The locked policy supersedes any example source address. It grants no access. Do not replace it with the example or authorize a key during preparation.

## Standard-user development path (current choice)

Leave the system SSH account and policy unapplied. Do not authorize the Dell key against a personal Mac account. Run the simulator locally. Windows can collect a one-shot preview without a service. Review the sanitized JSON and use the existing offline import only when a new observation is wanted.

    npm run host -- offline HOST_UUID PATH_TO_SANITIZED_JSON
    npm run host:offline-status -- HOST_UUID

The second command reads only the local registry and counts offline observations separately. They never set live status, count toward the authenticated memory trial, or allow scheduling. This approach needs no new account, SSH listener, trust installation or firewall change. A future live transport requires separate design and approval.
