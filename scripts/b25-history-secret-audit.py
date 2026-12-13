"""Read-only audit of reachable Git blobs. Logs aggregate counts ONLY.

Not an exhaustive credential scanner. No network verification, history rewrite,
credential values, blob IDs, filenames, or findings artifacts in public CI.
"""
import base64
import collections
import json
import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MAX_BLOB = 8 * 1024 * 1024
PATTERNS = {
    "private_key": re.compile(rb"-----BEGIN (?:RSA |EC |OPENSSH |DSA |ENCRYPTED )?PRIVATE KEY-----"),
    "supabase_secret": re.compile(rb"\bsb_secret_[A-Za-z0-9_-]{20,}"),
    "github_token": re.compile(rb"\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{50,})"),
    "aws_access_key_id": re.compile(rb"\b(?:AKIA|ASIA)[A-Z0-9]{16}\b"),
    "slack_token": re.compile(rb"\bxox[baprs]-[A-Za-z0-9-]{20,}"),
}
JWT = re.compile(rb"\beyJ[A-Za-z0-9_-]{5,}\.([A-Za-z0-9_-]{5,4096})\.[A-Za-z0-9_-]{16,}")
PRIVILEGED_ROLES = {"service_role", "supabase_admin"}

def detect(data):
    kinds = {name for name, pattern in PATTERNS.items() if pattern.search(data)}
    for m in JWT.finditer(data):
        try:
            payload = m.group(1)
            obj = json.loads(base64.urlsafe_b64decode(payload + b"=" * (-len(payload) % 4)))
            if isinstance(obj, dict) and obj.get("role") in PRIVILEGED_ROLES:
                kinds.add("privileged_jwt")
        except (ValueError, TypeError, UnicodeError):
            pass
    return kinds

def git(root, *args, input=None):
    return subprocess.run(["git", *args], cwd=root, input=input, stdout=subprocess.PIPE,
                          stderr=subprocess.DEVNULL, check=True).stdout

def audit(root):
    if git(root, "rev-parse", "--is-shallow-repository").strip() != b"false":
        raise RuntimeError("Shallow history is not eligible")
    objects = git(root, "rev-list", "--objects", "--no-object-names", "--all", "HEAD")
    metadata = git(root, "cat-file", "--batch-check=%(objectname) %(objecttype) %(objectsize)", input=objects)
    counts = collections.Counter()
    findings = collections.Counter()
    candidates = []
    for line in metadata.splitlines():
        fields = line.split()
        if len(fields) != 3:
            raise RuntimeError("Incomplete object metadata")
        oid, kind, size = fields
        if kind != b"blob":
            continue
        counts["reachable_unique_blobs"] += 1
        size = int(size)
        if size > MAX_BLOB:
            counts["skipped_large"] += 1
        else:
            candidates.append((oid, size))
    proc = subprocess.Popen(["git", "cat-file", "--batch"], cwd=root, stdin=subprocess.PIPE,
                            stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
    try:
        for oid, size in candidates:
            proc.stdin.write(oid + b"\n")
            proc.stdin.flush()
            if proc.stdout.readline().split() != [oid, b"blob", str(size).encode()]:
                raise RuntimeError("Incomplete object read")
            data = proc.stdout.read(size)
            if len(data) != size or proc.stdout.read(1) != b"\n":
                raise RuntimeError("Incomplete blob")
            if b"\0" in data:
                counts["skipped_binary"] += 1
                continue
            counts["scanned_text_blobs"] += 1
            kinds = detect(data)
            if kinds:
                counts["blobs_with_candidate"] += 1
                findings.update(kinds)
        proc.stdin.close()
        if proc.wait() != 0:
            raise RuntimeError("Object reader failed")
    finally:
        if proc.poll() is None:
            proc.kill()
            proc.wait()
        proc.stdout.close()
        if not proc.stdin.closed:
            proc.stdin.close()
    return counts, findings

def main():
    try:
        counts, findings = audit(ROOT)
    except Exception:
        # Never print exception details that could contain sensitive data.
        print("BLOCKED: historical audit could not complete")
        return 2
    for key in ("reachable_unique_blobs", "scanned_text_blobs", "skipped_large",
                "skipped_binary", "blobs_with_candidate"):
        print(key + ": " + str(counts[key]))
    for name in sorted((*PATTERNS, "privileged_jwt")):
        print(name + ": " + str(findings[name]))
    if findings:
        print("REVIEW REQUIRED: candidate patterns found; investigate privately. No values logged.")
        return 1
    print("PASS: no candidate patterns in scanned reachable text blobs; coverage is limited.")
    return 0

if __name__ == "__main__":
    raise SystemExit(main())
