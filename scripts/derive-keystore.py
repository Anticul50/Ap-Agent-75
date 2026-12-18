#!/usr/bin/env python3
"""
Cheia de semnare a APK-ului, derivată DETERMINIST dintr-o frază secretă (GitHub Secret ANDROID_KEY_SEED).
Aceeași frază => aceeași cheie și același certificat la fiecare construcție => actualizare fără dezinstalare.
Avantaj: secretul se poate pune de pe telefon (o frază), fără laptop, keytool sau fișiere.
Securitate: cât de lungă și de greu de ghicit e fraza (recomandat: 6+ cuvinte întâmplătoare).

Folosire: ANDROID_KEY_SEED=... python3 derive-keystore.py <ieșire.p12>
Scrie AP_KEYSTORE_PASSWORD / AP_KEY_PASSWORD / AP_KEY_ALIAS / AP_KEYSTORE_TYPE în $GITHUB_ENV, dacă există.
"""
import datetime
import hashlib
import os
import sys

from Crypto.PublicKey import RSA
from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.serialization import pkcs12
from cryptography.x509.oid import NameOID


class Drbg:
    """Flux de octeți determinist (SHA-256 în mod contor) din frază."""

    def __init__(self, seed: bytes):
        self.key = hashlib.sha256(b"ap-agent-apk-signing-v1|" + seed).digest()
        self.counter = 0
        self.buf = b""

    def __call__(self, n: int) -> bytes:
        while len(self.buf) < n:
            self.buf += hashlib.sha256(self.key + self.counter.to_bytes(8, "big")).digest()
            self.counter += 1
        out, self.buf = self.buf[:n], self.buf[n:]
        return out


def main() -> None:
    seed = os.environ.get("ANDROID_KEY_SEED", "").strip()
    if len(seed) < 20:
        sys.exit("ANDROID_KEY_SEED lipsește sau e prea scurtă (minim 20 de caractere).")
    out = sys.argv[1]
    sb = seed.encode("utf-8")

    rsa = RSA.generate(3072, randfunc=Drbg(sb), e=65537)
    key = serialization.load_pem_private_key(rsa.export_key("PEM", pkcs=8), password=None)

    name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "AP Agent"), x509.NameAttribute(NameOID.COUNTRY_NAME, "RO")])
    serial = int.from_bytes(hashlib.sha256(b"serial|" + sb).digest()[:16], "big") | 1
    cert = (
        x509.CertificateBuilder()
        .subject_name(name)
        .issuer_name(name)
        .public_key(key.public_key())
        .serial_number(serial)
        .not_valid_before(datetime.datetime(2026, 1, 1, tzinfo=datetime.timezone.utc))
        .not_valid_after(datetime.datetime(2126, 1, 1, tzinfo=datetime.timezone.utc))
        .sign(key, hashes.SHA256())  # RSA PKCS#1 v1.5: semnătură deterministă => certificat identic
    )
    password = hashlib.sha256(b"store|" + sb).hexdigest()[:32]
    data = pkcs12.serialize_key_and_certificates(
        b"ap-agent", key, cert, None, serialization.BestAvailableEncryption(password.encode())
    )
    with open(out, "wb") as f:
        f.write(data)

    fp = hashlib.sha256(cert.public_bytes(serialization.Encoding.DER)).hexdigest()
    print(f"Certificat SHA-256: {fp}")
    env = os.environ.get("GITHUB_ENV")
    if env:
        print(f"::add-mask::{password}")
        with open(env, "a") as f:
            f.write(f"AP_KEYSTORE_PATH={out}\nAP_KEYSTORE_PASSWORD={password}\nAP_KEY_PASSWORD={password}\nAP_KEY_ALIAS=ap-agent\nAP_KEYSTORE_TYPE=PKCS12\n")


if __name__ == "__main__":
    main()
