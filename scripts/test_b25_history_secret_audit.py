import base64
import importlib.util
import json
import subprocess
import tempfile
import unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location("audit", Path(__file__).with_name("b25-history-secret-audit.py"))
audit = importlib.util.module_from_spec(spec)
spec.loader.exec_module(audit)

def jwt(role):
    encode = lambda obj: base64.urlsafe_b64encode(json.dumps(obj).encode()).rstrip(b"=")
    return encode({"alg": "HS256"}) + b"." + encode({"role": role}) + b"." + b"x" * 24

class AuditTests(unittest.TestCase):
    def test_patterns(self):
        self.assertIn("supabase_secret", audit.detect(b"sb_" + b"secret_" + b"x" * 24))
        self.assertIn("github_token", audit.detect(b"gh" + b"p_" + b"x" * 36))
        self.assertIn("private_key", audit.detect(b"-----BEGIN " + b"PRIVATE KEY-----"))
        self.assertEqual(audit.detect(b"sb_publishable_" + b"x" * 30), set())
    def test_privileged_jwt(self):
        self.assertEqual(audit.detect(jwt("service_role")), {"privileged_jwt"})
        self.assertEqual(audit.detect(jwt("anon")), set())
        self.assertEqual(audit.detect(jwt(["service_role"])), set())
    def test_deleted_blob_still_scanned(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            def git(*args):
                subprocess.run(["git", *args], cwd=root, check=True,
                               stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            git("init")
            git("config", "user.name", "Synthetic test")
            git("config", "user.email", "test@example.invalid")
            path = root / "fixture.txt"
            path.write_bytes(b"sb_" + b"secret_" + b"x" * 24)
            git("add", ".")
            git("commit", "-m", "synthetic first version")
            path.write_bytes(b"safe")
            git("add", ".")
            git("commit", "-m", "synthetic second version")
            counts, findings = audit.audit(root)
            self.assertEqual(counts["scanned_text_blobs"], 2)
            self.assertEqual(counts["blobs_with_candidate"], 1)
            self.assertEqual(findings["supabase_secret"], 1)

if __name__ == "__main__":
    unittest.main()
