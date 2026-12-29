"""Check a public PKCS#10 DER file only. Never submits or issues a certificate."""
import argparse
import hashlib
import json
import uuid
from datetime import datetime, timezone
from pathlib import Path

from cryptography import x509
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.x509.oid import ExtendedKeyUsageOID, NameOID, SignatureAlgorithmOID


def require(condition, message):
    if not condition:
        raise ValueError(message)


def verify(data, digest, host_id, label):
    require(0 < len(data) <= 65536, "Invalid DER size")
    require(hashlib.sha256(data).hexdigest() == digest.lower(), "Transfer digest mismatch")
    req = x509.load_der_x509_csr(data)
    require(req.public_bytes(serialization.Encoding.DER) == data, "Expected one canonical request")
    require(req.signature_algorithm_oid == SignatureAlgorithmOID.ECDSA_WITH_SHA256, "Expected ECDSA SHA-256")
    key = req.public_key()
    require(isinstance(key, ec.EllipticCurvePublicKey) and isinstance(key.curve, ec.SECP256R1), "Expected P-256")
    require(req.is_signature_valid, "Invalid request signature")
    require(req.subject == x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, label)]), "Subject mismatch")
    extensions = req.extensions
    uri = "urn:cloud-frame:host:" + str(uuid.UUID(host_id))
    san = extensions.get_extension_for_class(x509.SubjectAlternativeName).value
    require(list(san) == [x509.UniformResourceIdentifier(uri)], "Expected only the registered host URI")
    usage = extensions.get_extension_for_class(x509.KeyUsage).value
    require(usage == x509.KeyUsage(True, False, False, False, False, False, False, False, False),
            "Expected digital signature only")
    eku = extensions.get_extension_for_class(x509.ExtendedKeyUsage).value
    require(list(eku) == [ExtendedKeyUsageOID.CLIENT_AUTH], "Expected client authentication only")
    allowed = (x509.SubjectAlternativeName, x509.KeyUsage, x509.ExtendedKeyUsage, x509.SubjectKeyIdentifier)
    for ext in extensions:
        if isinstance(ext.value, x509.BasicConstraints):
            require(not ext.value.ca, "CA privilege forbidden")
        else:
            require(isinstance(ext.value, allowed), "Unexpected extension " + ext.oid.dotted_string)
    spki = key.public_bytes(serialization.Encoding.DER, serialization.PublicFormat.SubjectPublicKeyInfo)
    return dict(hostId=host_id, label=label, sha256=digest.lower(), spkiSha256=hashlib.sha256(spki).hexdigest(),
                verifiedUtc=datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z"),
                profile="ECDSA-P256-SHA256", signatureVerified=True, certificateSigningAuthorized=False)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("file", type=Path)
    parser.add_argument("sha256")
    parser.add_argument("host_id")
    parser.add_argument("label")
    args = parser.parse_args()
    with args.file.open("rb") as stream:
        print(json.dumps(verify(stream.read(65537), args.sha256, args.host_id, args.label), indent=2))
