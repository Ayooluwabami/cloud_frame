# Cloud Frame offline pairing rehearsal

This bundle does not authorize a connection. Leave SSH settings, credentials, Windows trust, listeners, agent pairing and workloads unchanged. Never send private keys. The examples are review files, not installed settings.

## Measure Windows and Mac clock difference without connecting

Have both keyboards within reach. Use a fresh check after a wake or clock correction. The previous successful Windows sync and the earlier Mac time sample were taken separately and cannot establish the cross-device offset.

1. On Windows review Measure-CloudFrameClock.ps1 and run it in PowerShell from its extracted directory. Respect local execution policy. Inspect the Windows Time output. Stop for an unsynchronized leap indicator, invalid stratum, stale sync or unexpected source. Leave it waiting at the prompt.
2. On the Mac independently check network time against a trusted source. In the Cloud Frame project run the following with the registered UUID from Monitoring.

       npm run pairing -- clock HOST_UUID

3. Press Enter on the Mac to begin, immediately press Enter on Windows, then press Enter on the Mac as soon as the Windows capture finishes. Only then transcribe the printed Windows UTC value into the Mac prompt. Include all three millisecond digits and Z. Do not use an old stamp. If the order was wrong, repeat.
4. The Mac reports an interval for Windows time minus Mac time. A positive value means Windows is ahead. The actual sample instant must have fallen between the two Mac readings. Both endpoints must lie strictly inside ±5000 ms. A wide interval is inconclusive. Repeat more quickly instead of adjusting clocks based on this result. The Mac checks elapsed time against a monotonic timer. Evidence expires after five minutes. Rerun after sleep or a time adjustment.
5. Run the report command to recompute freshness. Require both withinTarget and fresh. This is a manual comparison, not authenticated time attestation. The receiver separately enforces ±60 seconds and replay checks.

       npm run pairing -- check HOST_UUID

The generated .local/pairing/HOST_UUID/preflight.json is a snapshot, never an authorization. Missing material is pending. An exit code of zero for check means the report was written. Review every field. No command in this workflow starts the receiver.

## SSH public identity

Read the Mac's ED25519 fingerprint locally and compare with the independently supplied value. Stop on a mismatch. After independent verification only, the following command stages a public pin under .local/pairing/HOST_UUID without changing any user's SSH settings.

    npm run pairing -- pin HOST_UUID SHA256:VERIFIED_VALUE

The staged cloud-frame-known-hosts entry uses the alias cloud-frame-telemetry. Verify its fingerprint again on Windows before any later installation. Review tunnel.conf.example and sshd-match.example. Check client configuration offline with the following command only. Keep -G. It prints the effective configuration and exits without opening a tunnel.

    ssh -G -F .\tunnel.conf.example cloud-frame-telemetry

The proposed account is cf-tunnel. Require a private verified destination, dedicated key, restricted source network, strict host pinning, no shell or subsystem sessions and only local forwarding to 127.0.0.1 port 4311. Verify actual effective server policy, not just a template. Never forward port 4310 or the database. Account setup and live testing require separate approval.

## Certificate review for a future approved trial

Keep private material off shared drives. The verified Dell request already uses a non-exportable TPM-backed ECDSA P-256 key with SHA-256 and URI SAN urn:cloud-frame:host:HOST_UUID. Do not regenerate or submit it. Request digitalSignature, clientAuth only, and up to 30 days. Confirm the issued leaf fingerprint independently before any binding. Renew at least seven days before expiry and recheck the replacement before retiring the previous leaf.

The Mac report expects OpenSSL 3 and the following PEM files under .local/host-tls/. Put each leaf first, followed by its intermediates in the same file.

- client.pem is the public Windows leaf chain. client-ca.pem is the approved client trust anchor.
- server.pem must have serverAuth only and IP SAN 127.0.0.1. server-ca.pem is the approved server trust anchor for offline verification.
- server-key.pem stays on the Mac with owner-only permissions. The check verifies the key match locally.

The report verifies chains against those files. It cannot establish independent issuer trust, revocation status, Windows private-key possession or Windows trust of the Mac server. Verify those separately. The existing host administration CLI is separate from this advisory check. Do not invoke pair or listen during rehearsal.

## Future supervised trial, currently paused

Obtain explicit approval before each setup change. Repeat clock verification immediately before the trial. After a verified leaf binding and restricted tunnel are separately approved, send exactly one measurement with the reviewed agent, without Watch. Require a genuine Boolean acknowledgement, one matching audit event, fresh lastSeen and schedulable=false. Stop the receiver and tunnel, revoke the temporary binding and confirm both port 4311 listeners are gone. Preserve the audit history. Stop on errors without automatic retries.

## Same-photo comparison without timed keypresses

Open Clock.html locally on both laptops. Check the device labels. Keep both clocks visible and advancing. Once both show Display updating, photograph both screens together in one sharp frame. Discard blurred or frozen frames. Send the photo to Mac Codex or use the following command with the two full readings from the same photo, including their UTC dates and milliseconds.

    npm run pairing -- photo HOST_UUID MAC_UTC WINDOWS_UTC

Use YYYY-MM-DDTHH:mm:ss.sssZ. The result is Windows minus Mac. The diagnostic reserves an estimated 1 second for display and camera delays and expires after five minutes. It cannot establish a guaranteed timing bound. It stays separate from the manual measurement and never enables pairing.
