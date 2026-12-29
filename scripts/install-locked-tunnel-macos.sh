#!/bin/sh
# Requires explicit macOS administrator approval. Installs no client key.
set -eu
[ "$(/usr/bin/id -u)" = 0 ] || { echo 'Administrator access required'; exit 1; }
export PATH=/usr/bin:/bin:/usr/sbin:/sbin
umask 077
target=/etc/ssh/sshd_config.d/900-cloud-frame.conf
test ! -e "$target" && test ! -L "$target" || exit 10
if id cf-tunnel >/dev/null 2>&1; then exit 11; fi
if dscl . -read /Users/cf-tunnel >/dev/null 2>&1; then exit 12; fi
test ! -e /etc/ssh/cloud-frame && test ! -L /etc/ssh/cloud-frame || exit 13
sshd -t
owner=${SUDO_USER:-$(stat -f '%Su' /dev/console)}
case "$owner" in ''|root|*[!a-zA-Z0-9._-]*) exit 15;; esac
before=$(sshd -T -C user=$owner,host=localhost,addr=127.0.0.1)
uidnum=601
while id "$uidnum" >/dev/null 2>&1; do uidnum=$((uidnum+1)); done
test "$uidnum" -lt 1000
staging=$(mktemp -d /private/etc/ssh/cf.XXXXXXXX)
trap 'rm -f "$staging/config"; rmdir "$staging"' EXIT
cat > "$staging/config" <<'POLICY'
# Cloud Frame telemetry account. Locked pending separate live approval.
Match User cf-tunnel
    DenyUsers cf-tunnel
    AuthorizedKeysFile /etc/ssh/cloud-frame/%u.keys
    AuthenticationMethods publickey
    PubkeyAuthentication yes
    PubkeyAcceptedAlgorithms ssh-ed25519
    PasswordAuthentication no
    KbdInteractiveAuthentication no
    PermitEmptyPasswords no
    MaxSessions 0
    PermitTTY no
    PermitUserRC no
    AllowAgentForwarding no
    X11Forwarding no
    AllowTcpForwarding local
    AllowStreamLocalForwarding no
    PermitOpen 127.0.0.1:4311
    PermitListen none
    GatewayPorts no
    PermitTunnel no
Match all
POLICY
chmod 644 "$staging/config"
ln "$staging/config" "$target"
check_policy(){
 sshd -t || return 1
 after=$(sshd -T -C user=$owner,host=localhost,addr=127.0.0.1) || return 1
 test "$before" = "$after" || return 1
 for address in 127.0.0.1 192.0.2.10 ::1; do
  cfg=$(sshd -T -C user=cf-tunnel,host=localhost,addr=$address) || return 1
  for rule in 'denyusers cf-tunnel' 'maxsessions 0' 'allowtcpforwarding local' 'permitopen 127.0.0.1:4311' 'permitlisten none' 'allowagentforwarding no' 'permittty no' 'passwordauthentication no' 'authenticationmethods publickey' 'authorizedkeysfile /etc/ssh/cloud-frame/%u.keys'; do
   printf '%s\n' "$cfg" | grep -Fxiq "$rule" || { echo "failed check $rule"; return 1; }
  done
 done
}
if ! check_policy; then unlink "$target"; exit 14; fi
mkdir -m 755 /etc/ssh/cloud-frame
: > /etc/ssh/cloud-frame/cf-tunnel.keys
chmod 600 /etc/ssh/cloud-frame/cf-tunnel.keys
account=/Users/cf-tunnel
dscl . -create "$account"
dscl . -create "$account" Password '*'
dscl . -create "$account" UserShell /usr/bin/false
dscl . -create "$account" NFSHomeDirectory /var/empty
dscl . -create "$account" IsHidden 1
dscl . -create "$account" PrimaryGroupID 20
dscl . -create "$account" RealName 'Cloud Frame restricted tunnel'
dscl . -create "$account" UniqueID "$uidnum"
check_policy
id cf-tunnel
dscl . -read "$account" UserShell NFSHomeDirectory IsHidden
echo "SSH access denied. Empty key file. Other account configuration unchanged."
