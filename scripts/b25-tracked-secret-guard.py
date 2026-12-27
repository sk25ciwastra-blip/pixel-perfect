"""Read-only working-tree guard for tracked files. Never print secret values."""
import re
import subprocess
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = {}
for prefix in ("", "VITE_"):
    PUBLIC[prefix + "SUPABASE_PROJECT_ID"] = r"[a-z0-9]{20}"
    PUBLIC[prefix + "SUPABASE_PUBLISHABLE_KEY"] = r"sb_publishable_[A-Za-z0-9_-]{16,}"
    PUBLIC[prefix + "SUPABASE_URL"] = "url"
for feature in ("COMBINED_PAYMENT", "EXTRA_GUEST"):
    for suffix in ("", "_BACKEND_READY", "_OWNER_APPROVED"):
        PUBLIC["VITE_FEATURE_" + feature + suffix] = r"(?:true|false)"
PUBLIC["VITE_POS58_OFFICIAL_PHYSICAL_ENABLED"] = r"(?:true|false)"
PUBLIC["VITE_POS58_FNB_PHYSICAL_ENABLED"] = r"(?:true|false)"
PUBLIC["VITE_FEATURE_RECEIPT_58MM"] = r"(?:true|false)"
PUBLIC["VITE_FEATURE_RECEIPT_BACKEND_READY"] = r"(?:true|false)"
PUBLIC["VITE_FEATURE_RECEIPT_OWNER_APPROVED"] = r"(?:true|false)"
PUBLIC["VITE_FEATURE_EXTRA_GUEST_APPROVED_HOSTS"] = r"[a-zA-Z0-9.-]+(?:,\s*[a-zA-Z0-9.-]+)*"
MARKERS = {
    "private-key": re.compile(rb"-----BEGIN (?:RSA |EC |OPENSSH |DSA |ENCRYPTED )?PRIVATE KEY-----"),
    "supabase-secret": re.compile(rb"\bsb_secret_[A-Za-z0-9_-]{20,}"),
    "github-token": re.compile(rb"\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{50,})"),
}

def env_errors(contents):
    errors, seen = [], set()
    for i, line in enumerate(contents.splitlines(), 1):
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        name, sep, value = line.partition("=")
        if not sep or name not in PUBLIC or name in seen:
            errors.append(f"line {i}: unknown, duplicate or malformed variable")
            continue
        seen.add(name)
        value = value.strip()
        if len(value) >= 2 and value[0] == value[-1] and value[0] in "\"'":
            value = value[1:-1]
        pattern = PUBLIC[name]
        if pattern == "url":
            try:
                u = urlsplit(value)
                host = u.hostname or ""
                valid = (u.scheme == "https" and not u.username and not u.password
                         and not u.query and not u.fragment and u.path in ("", "/")
                         and u.port in (None, 443)
                         and host.endswith((".lovable.cloud", ".supabase.co")))
            except ValueError:
                valid = False
        else:
            valid = bool(re.fullmatch(pattern, value))
        if not valid:
            errors.append(f"line {i}: value not recognized as public configuration")
    return errors

def forbidden_path(path):
    name = Path(path).name.lower()
    return ((name.startswith(".env") and path not in (".env", ".env.example"))
            or name.startswith(".dev.vars")
            or name.endswith((".pem", ".key", ".p12", ".pfx", ".backup", ".dump", ".sql.gz"))
            or (name.endswith(".zip") and "backup" in name)
            or name in ("credentials.json", "secrets.json"))

def scan():
    files = subprocess.check_output(["git", "ls-files", "-z"], cwd=ROOT).split(b"\0")
    failures = []
    checked = 0
    for raw in files:
        if not raw:
            continue
        name = raw.decode("utf-8", errors="surrogateescape")
        path = ROOT / name
        if forbidden_path(name):
            failures.append((name, "private file type"))
            continue
        if path.is_symlink() or not path.is_file():
            continue
        if name in (".env", ".env.example"):
            for e in env_errors(path.read_text(encoding="utf-8")):
                failures.append((name, e))
        data = path.read_bytes()
        if b"\0" in data:
            continue
        checked += 1
        for label, regex in MARKERS.items():
            for match in regex.finditer(data):
                # The guard itself contains the definition, but never a real value.
                failures.append((name, f"{label} at line {data.count(bytes([10]), 0, match.start()) + 1}"))
    for name, reason in failures:
        print("BLOCKED:", repr(name), reason)
    print(f"Checked {checked} tracked text files; {len(failures)} findings (values suppressed).")
    return 1 if failures else 0

if __name__ == "__main__":
    raise SystemExit(scan())
