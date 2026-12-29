"""Read only local templates. No sockets, keys, certificate generation or system edits."""
import configparser
import subprocess
import sys
import uuid
from pathlib import Path


def require(ok, msg):
    if not ok:
        raise ValueError(msg)


def check(host):
    folder = Path(".local/pairing") / str(uuid.UUID(host))
    profile = configparser.ConfigParser(interpolation=None)
    profile.read(folder / "ca-review.cnf")
    for role in ("client", "server"):
        root, leaf = profile[role + "_root"], profile[role + "_leaf"]
        for section in (root, leaf):
            require(section["extendedKeyUsage"] == role + "Auth", "Wrong EKU")
        require(root["basicConstraints"] == "critical,CA:true,pathlen:0" and
                root["keyUsage"] == "critical,keyCertSign,cRLSign", "Wrong CA authority")
        require(leaf["basicConstraints"] == "critical,CA:false" and
                leaf["keyUsage"] == "critical,digitalSignature", "Wrong leaf authority")
        san = "URI:urn:cloud-frame:host:" + host if role == "client" else "IP:127.0.0.1"
        require(leaf["subjectAltName"] == san, "Wrong SAN")
    server = folder / "sshd-review.conf"
    draft = server.read_text()
    require(draft.strip() == Path("apps/host-agent/preflight/sshd-match.example").read_text().strip(),
            "Unexpected SSH draft changes")
    subprocess.run(["/usr/sbin/sshd", "-G", "-f", str(server)], stdout=subprocess.DEVNULL, check=True)
    # Inspect directives in isolation, without pretending that the missing account is active.
    block = draft.split("\nMatch User cf-tunnel\n")[1].split("Match all")[0]
    effective = subprocess.check_output(["/usr/sbin/sshd", "-G", "-f", "/dev/stdin"],
                                        input=block, text=True).lower().splitlines()
    for setting in ("authenticationmethods publickey", "pubkeyacceptedalgorithms ssh-ed25519",
                    "passwordauthentication no", "kbdinteractiveauthentication no", "maxsessions 0",
                    "allowagentforwarding no", "allowtcpforwarding local", "permitlisten none",
                    "allowstreamlocalforwarding no", "permittty no", "x11forwarding no",
                    "permittunnel no", "permituserrc no", "gatewayports no"):
        require(setting in effective, setting)
    require([s for s in effective if s.startswith("permitopen ")] == ["permitopen 127.0.0.1:4311"],
            "Unexpected forwarding permission")
    client = subprocess.check_output(["ssh", "-G", "-F", str(folder / "tunnel-review.conf"),
                                     "cloud-frame-telemetry"], text=True).splitlines()
    for setting in ("user cf-tunnel", "sessiontype none", "batchmode yes", "forwardagent no",
                    "stricthostkeychecking true", "forwardx11 no", "hostkeyalgorithms ssh-ed25519",
                    "exitonforwardfailure yes", "identitiesonly yes", "preferredauthentications publickey"):
        require(setting in client, setting)
    forwards = [s for s in client if s.startswith(("localforward ", "remoteforward ", "dynamicforward "))]
    require(forwards == ["localforward [127.0.0.1]:4311 [127.0.0.1]:4311"], "Unexpected tunnel")
    print("CA extension values and SSH drafts passed. Source placeholder and account checks remain pending.")


if __name__ == "__main__":
    check(sys.argv[1])
