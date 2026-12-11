#!/usr/bin/env python3
"""Write a release keystore for the Quest store build.

If ANDROID_KEYSTORE_BASE64 is set, that file is the signing key. Keep using it.

Otherwise the key is derived from ANDROID_KEYSTORE_PASSWORD, so the same secret
produces the same certificate on every runner. Do not change the password after
the first upload Meta accepts. The alias is shush unless ANDROID_KEY_ALIAS is set.
The key password matches the store password, because Godot has one release password.
"""

import datetime
import hashlib
import hmac
import os
import subprocess
import sys
import tempfile
from pathlib import Path


def die(message: str) -> None:
    print(message, file=sys.stderr)
    raise SystemExit(1)


class CounterBytes:
    def __init__(self, seed: bytes) -> None:
        self.seed = seed
        self.n = 0

    def __call__(self, nbytes: int) -> bytes:
        out = b""
        while len(out) < nbytes:
            out += hmac.new(self.seed, self.n.to_bytes(8, "big"), hashlib.sha256).digest()
            self.n += 1
        return out[:nbytes]


def derived_pem(password: str) -> tuple[bytes, bytes]:
    from Crypto.PublicKey import RSA
    from cryptography import x509
    from cryptography.hazmat.primitives import hashes, serialization
    from cryptography.hazmat.primitives.serialization import load_pem_private_key
    from cryptography.x509.oid import NameOID

    seed = hashlib.sha256(b"shush-quest-signing-v1\0" + password.encode("utf-8")).digest()
    key = RSA.generate(2048, randfunc=CounterBytes(seed), e=65537)
    private = load_pem_private_key(key.export_key(format="PEM"), password=None)
    name = x509.Name(
        [
            x509.NameAttribute(NameOID.COMMON_NAME, "SHUSH"),
            x509.NameAttribute(NameOID.ORGANIZATION_NAME, "SHUSH"),
            x509.NameAttribute(NameOID.COUNTRY_NAME, "US"),
        ]
    )
    cert = (
        x509.CertificateBuilder()
        .subject_name(name)
        .issuer_name(name)
        .public_key(private.public_key())
        .serial_number(1)
        .not_valid_before(datetime.datetime(2026, 1, 1, tzinfo=datetime.timezone.utc))
        .not_valid_after(datetime.datetime(2050, 1, 1, tzinfo=datetime.timezone.utc))
        .sign(private, hashes.SHA256())
    )
    key_pem = private.private_bytes(
        serialization.Encoding.PEM,
        serialization.PrivateFormat.TraditionalOpenSSL,
        serialization.NoEncryption(),
    )
    cert_pem = cert.public_bytes(serialization.Encoding.PEM)
    return key_pem, cert_pem


def write_pkcs12(path: Path, password: str, alias: str, key_pem: bytes, cert_pem: bytes) -> None:
    with tempfile.TemporaryDirectory() as tmp:
        key_path = Path(tmp) / "key.pem"
        cert_path = Path(tmp) / "cert.pem"
        key_path.write_bytes(key_pem)
        cert_path.write_bytes(cert_pem)
        subprocess.run(
            [
                "openssl",
                "pkcs12",
                "-export",
                "-inkey",
                str(key_path),
                "-in",
                str(cert_path),
                "-out",
                str(path),
                "-name",
                alias,
                "-passout",
                "env:STOREPASS",
            ],
            check=True,
            env={**os.environ, "STOREPASS": password},
        )


def main() -> None:
    if len(sys.argv) != 2:
        die("usage: stable_keystore.py <release.keystore>")
    dest = Path(sys.argv[1])
    password = os.environ.get("ANDROID_KEYSTORE_PASSWORD", "")
    alias = os.environ.get("ANDROID_KEY_ALIAS", "shush") or "shush"
    encoded = os.environ.get("ANDROID_KEYSTORE_BASE64", "").strip()
    if encoded:
        if not password:
            die("ANDROID_KEYSTORE_BASE64 is set but ANDROID_KEYSTORE_PASSWORD is empty.")
        import base64

        dest.write_bytes(base64.b64decode(encoded))
        print("Using the keystore from ANDROID_KEYSTORE_BASE64.")
        return
    if len(password) < 16:
        die("ANDROID_KEYSTORE_PASSWORD must be at least 16 characters. It is the stable signing secret.")
    if any(ch in password for ch in "\"\\\n\r"):
        die("ANDROID_KEYSTORE_PASSWORD cannot contain quotes, backslashes, or line breaks.")
    key_pem, cert_pem = derived_pem(password)
    write_pkcs12(dest, password, alias, key_pem, cert_pem)
    print("Derived the release keystore from ANDROID_KEYSTORE_PASSWORD. Keep that secret unchanged.")


if __name__ == "__main__":
    main()
