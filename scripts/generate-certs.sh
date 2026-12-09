#!/usr/bin/env bash

set -euo pipefail

# Locate the project regardless of the current directory.
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

CERT_DIR="${ROOT_DIR}/nginx/certs"

KEY_FILE="${CERT_DIR}/localhost.key"
CERT_FILE="${CERT_DIR}/localhost.crt"

# Allows selecting a specific OpenSSL installation.
OPENSSL="${OPENSSL:-openssl}"

mkdir -p "$CERT_DIR"

# Avoid accidentally replacing a certificate
# that is already being trusted by clients.
if [[ -e "$KEY_FILE" || -e "$CERT_FILE" ]]; then

    echo "Certificate or private key already exists."
    echo "Remove the old files explicitly before regenerating."

    exit 1
fi

# Restrict permissions on newly created files.
umask 077

# Temporary OpenSSL configuration.
CONFIG_FILE="$(mktemp)"

trap 'rm -f "$CONFIG_FILE"' EXIT

cat > "$CONFIG_FILE" <<'CONF'
[req]
prompt = no
distinguished_name = dn
x509_extensions = extensions

[dn]
CN = localhost
O = NGINX Playground

[extensions]
subjectAltName = @alt_names
basicConstraints = critical,CA:FALSE
keyUsage = critical,digitalSignature,keyEncipherment
extendedKeyUsage = serverAuth
subjectKeyIdentifier = hash

[alt_names]
DNS.1 = localhost
IP.1 = 127.0.0.1
CONF

# Generate:
# - RSA 2048-bit private key
# - Self-signed X.509 certificate
# - SHA-256 signature
# - 365-day validity
#
# -nodes means the private key is not encrypted
# with a passphrase, allowing unattended startup.

"$OPENSSL" req \
    -x509 \
    -newkey rsa:2048 \
    -sha256 \
    -nodes \
    -days 365 \
    -keyout "$KEY_FILE" \
    -out "$CERT_FILE" \
    -config "$CONFIG_FILE"

# Private key: readable only by its owner.
chmod 600 "$KEY_FILE"

# Certificate: public information.
chmod 644 "$CERT_FILE"

echo
echo "TLS certificate generated successfully."
echo
echo "Certificate: $CERT_FILE"
echo "Private key: $KEY_FILE"
echo

"$OPENSSL" x509 \
    -in "$CERT_FILE" \
    -noout \
    -subject \
    -issuer \
    -dates