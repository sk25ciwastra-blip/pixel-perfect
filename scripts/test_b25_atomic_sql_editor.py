"""Check candidate source bytes; generate disposable test variants.
Actual migrations 23/24, simulated 25-29 only; never point to LIVE.
"""
import hashlib,json,pathlib,re,sys
root=pathlib.Path(".")
bundle=(root/"supabase/owner-activation/B25_ATOMIC_SQL_EDITOR_CANDIDATE_REVIEW_ONLY.sql").read_text(encoding="utf-8")
journal=json.loads((root/"drizzle/migrations/meta/_journal.json").read_text())
baseline=json.loads((root/"supabase/owner-activation/review-bundle/live-ledger-baseline.json").read_text())["entries"]
assert len(baseline)==23 and len(journal["entries"])==31
assert len(re.findall(r"INSERT INTO drizzle\.__drizzle_migrations",bundle))==7
test=bundle
fixtures=[
"CREATE TABLE public.b25_test_first(id integer); INSERT INTO public.b25_test_first VALUES (1);\n",
"CREATE TABLE public.hk_linen_policy_config(enforce_ready boolean); INSERT INTO public.hk_linen_policy_config VALUES(false);\n",
"CREATE TABLE public.b25_test_closing(id integer);\n",
"CREATE SCHEMA b25_limited_walkin; CREATE TABLE b25_limited_walkin.config(enabled boolean); INSERT INTO b25_limited_walkin.config VALUES(false);\n",
"CREATE TABLE public.b25_test_last(id integer);\n",
]
for e in journal["entries"][23:30]:
    idx=e["idx"]
    path=root/"drizzle/migrations"/(e["tag"]+".sql")
    raw=path.read_bytes()
    hash_=hashlib.sha256(raw).hexdigest()
    delim=f"$b25_src_{idx}$"
    assert bundle.count(delim)==2
    inner=bundle.split(delim)[1]
    assert inner.encode("utf-8")==raw,e["tag"]
    assert bundle.count(hash_)==3,(e["tag"],bundle.count(hash_))
    assert f"VALUES ('{hash_}',{e['when']});" in bundle
    if idx>=25:
        new=fixtures[idx-25]
        test=test.replace(delim+inner+delim,delim+new+delim,1).replace(hash_,hashlib.sha256(new.encode()).hexdigest())
print("Exact seven source bytes and journal hashes: PASS")
out=pathlib.Path(sys.argv[1]);out.mkdir(parents=True,exist_ok=True)
init="CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN; CREATE SCHEMA drizzle; CREATE TABLE drizzle.__drizzle_migrations(id serial PRIMARY KEY,hash text NOT NULL,created_at bigint);\n"
init+="INSERT INTO drizzle.__drizzle_migrations(hash,created_at) VALUES "+",".join(f"('{x['hash']}',{x['created_at']})" for x in baseline)+";\n"
(out/"init.sql").write_text(init)
(out/"success.sql").write_bytes(test.encode("utf-8"))
(out/"failure.sql").write_bytes(test.replace("RAISE NOTICE 'B25 SQL 0023-0029 and exact journal 30/30 complete';","RAISE EXCEPTION 'intentional late failure';",1).encode("utf-8"))
(out/"crlf.sql").write_bytes(test.replace("\n","\r\n").encode("utf-8"))
(out/"verify-rollback.sql").write_text("""DO $$ BEGIN
IF (SELECT count(*) FROM drizzle.__drizzle_migrations)<>23
OR to_regclass('public.b25_test_first') IS NOT NULL
OR to_regnamespace('b25_limited_walkin') IS NOT NULL
OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('public.read_payment_confirmation_refunds(uuid)')) IS DISTINCT FROM 'b0e6ffc041411809fca36224607af5d2'
THEN RAISE EXCEPTION 'rollback mismatch'; END IF; END $$;
""")
(out/"verify-success.sql").write_text("""DO $$ BEGIN
IF (SELECT count(*) FROM drizzle.__drizzle_migrations)<>30
OR to_regclass('public.b25_test_first') IS NULL
OR to_regclass('public.b25_test_last') IS NULL
OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('public.read_payment_confirmation_refunds(uuid)')) IS DISTINCT FROM '23ab59e05e6222a1df0057d90a25e6da'
THEN RAISE EXCEPTION 'success mismatch'; END IF; END $$;
""")
