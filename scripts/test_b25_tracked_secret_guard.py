import importlib.util
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location("guard", Path(__file__).with_name("b25-tracked-secret-guard.py"))
guard = importlib.util.module_from_spec(spec)
spec.loader.exec_module(guard)

class GuardTests(unittest.TestCase):
    def test_public_config(self):
        self.assertEqual(guard.env_errors("SUPABASE_PROJECT_ID=" + "a"*20
            + "\nVITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_" + "a"*24
            + "\nSUPABASE_URL=https://example.supabase.co\nVITE_FEATURE_EXTRA_GUEST=false"), [])
    def test_receipt_public_boolean_only(self):
        keys = ("VITE_POS58_OFFICIAL_PHYSICAL_ENABLED", "VITE_POS58_FNB_PHYSICAL_ENABLED", "VITE_FEATURE_RECEIPT_58MM", "VITE_FEATURE_RECEIPT_BACKEND_READY", "VITE_FEATURE_RECEIPT_OWNER_APPROVED")
        self.assertEqual(guard.env_errors("\n".join(k+'="true"' for k in keys)), [])
        for k in keys:
            self.assertTrue(guard.env_errors(k+"=not-a-boolean"))
            self.assertTrue(guard.env_errors(k+"=true\n"+k+"=false"))
        self.assertTrue(guard.env_errors("VITE_POS58_OFFICIAL_PHYSICAL_PRIVATE_KEY_PEM=synthetic"))
        self.assertTrue(guard.env_errors("POS58_FNB_PHYSICAL_ENABLED=true"))
    def test_secret_and_unknown(self):
        self.assertTrue(guard.env_errors("SUPABASE_SERVICE_ROLE_KEY=synthetic"))
        self.assertTrue(guard.env_errors("SUPABASE_PUBLISHABLE_KEY=sb_"+"secret_"+"a"*24))
        self.assertTrue(guard.env_errors("SUPABASE_URL=https://user:pass@example.supabase.co"))
        self.assertTrue(guard.env_errors("VITE_FEATURE_EXTRA_GUEST=false\nVITE_FEATURE_EXTRA_GUEST=true"))
    def test_paths(self):
        for name in ("x/.env.local", "private.backup.zip", "x/credentials.json", "server.pem"):
            self.assertTrue(guard.forbidden_path(name))
        self.assertFalse(guard.forbidden_path(".env"))
        self.assertFalse(guard.forbidden_path("supabase/migrations/20261214_example.sql"))
    def test_markers(self):
        self.assertTrue(guard.MARKERS["supabase-secret"].search(("sb_"+"secret_"+"x"*24).encode()))
        self.assertFalse(guard.MARKERS["supabase-secret"].search(b"sb_secret_"))
        self.assertTrue(guard.MARKERS["github-token"].search(("gh"+"p_"+"x"*36).encode()))

if __name__ == "__main__":
    unittest.main()
