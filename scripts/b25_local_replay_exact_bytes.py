"""Local-only improvement to the already working v5 restore wrapper.
No Cloud connection, no backup upload, no migration/guard edits.
Requires v5 (the local targeted-ACL wrapper) and original arguments.
"""
import sys, pathlib, hashlib, re, json

PINNED = {
    "0023_payment_confirmation_charge_context.sql": "9bf4f4b4aaa15a38bacb0ebbc7fea92896031ac4",
    "0024_payment_confirmation_staff_names.sql": "24c21a18736aad2ae4cfaf6bb377deb068039212",
    "0025_housekeeping_source_transfer.sql": "25c2a52f12736e208fd92c9dbaaa7407c2dd7c3c",
    "0026_housekeeping_linen_72h.sql": "ac4d1d740c4782ba49f3147a27f138730d223d44",
    "0027_closing_mandatory_setor.sql": "ad3da13bd8bc52e0f36c7c2ed9a7ecacb760eba3",
    "0028_limited_walkin.sql": "cbc3c457a5232f9ec93af696a9d712b25afcc0e7",
    "0029_pos58_live_compatibility.sql": "b9121aa4e0b2b1e51cef1df9045187593efcad39",
}
def git_blob(data):
    return hashlib.sha1(b"blob "+str(len(data)).encode("ascii")+b"\0"+data).hexdigest()

def canonical_sql(file):
    data = file.read_bytes()
    if git_blob(data) == PINNED[file.name]:
        return data
    normalized = data.replace(b"\r\n", b"\n")
    if git_blob(normalized) != PINNED[file.name]:
        raise ValueError("MIGRATION_BYTES_MISMATCH: "+file.name)
    print("B25_CRLF_CORRECTED:",file.name,flush=True)
    return normalized

RPC_CHECK = """SELECT 'B25_RPC_GUARD ' || json_build_object(
'body_hash',md5(prosrc),'lf_hash',md5(replace(prosrc,chr(13)||chr(10),chr(10))),
'owner_is_postgres',pg_get_userbyid(proowner)='postgres',
'security_definer',prosecdef,'stable',provolatile='s',
'search_path_empty',coalesce('search_path=""'=ANY(proconfig),false),
'authenticated_execute',has_function_privilege('authenticated',oid,'EXECUTE'),
'anon_execute',has_function_privilege('anon',oid,'EXECUTE'),
'service_role_execute',has_function_privilege('service_role',oid,'EXECUTE'))::text
FROM pg_proc WHERE oid=to_regprocedure('public.read_payment_confirmation_refunds(uuid)');
"""

def replay_exact(replay, files, local_env, log):
    # Use the original localhost-only command. Send a single LF/UTF8 byte stream.
    assert "--single-transaction" in replay and "-f" not in replay
    if list(replay[1:3]) != ["-h","127.0.0.1"]:
        raise ValueError("NOT_LOCALHOST")
    if replay[replay.index("-d")+1] != "b25_temporary_restore_only":
        raise ValueError("NOT_DISPOSABLE_DB")
    if [file.name for file in files] != list(PINNED):
        raise ValueError("MIGRATION_ORDER_MISMATCH")
    parts = [b"SET client_encoding = 'UTF8';\n"]
    for file in files:
        data = canonical_sql(file)
        parts.append(("\\echo B25_STEP "+file.name+"\n").encode("ascii"))
        if file.name.startswith(("0023_","0024_")):
            parts.append(RPC_CHECK.encode("ascii"))
        parts.append(data+b"\n")
        parts.append(("\\echo B25_SQL_OK "+file.name+"\n").encode("ascii"))
    parts.append(RPC_CHECK.encode("ascii"))
    print("B25_PINNED_BYTES: 7/7 PASS",flush=True)
    import subprocess
    env = dict(local_env, PGCLIENTENCODING="UTF8")
    with log.open("wb") as out:
        result = subprocess.run(replay+["-q","-A","-t","-f","-"],env=env,
             input=b"".join(parts),stdout=out,stderr=subprocess.STDOUT,
             timeout=600,check=False)
    for line in log.read_text(encoding="utf-8",errors="replace").splitlines():
        if re.fullmatch(r"B25_(?:STEP|SQL_OK) 00\d\d_[A-Za-z0-9_]+\.sql",line):
            print(line,flush=True)
        elif line.startswith("B25_RPC_GUARD "):
            try:
                meta=json.loads(line[len("B25_RPC_GUARD "):])
                allowed={"body_hash","lf_hash","owner_is_postgres","security_definer","stable","search_path_empty","authenticated_execute","anon_execute","service_role_execute"}
                if set(meta)==allowed and all(isinstance(v,bool) or (isinstance(v,str) and re.fullmatch("[0-9a-f]{32}",v)) for v in meta.values()):
                    print("B25_RPC_GUARD "+json.dumps(meta,sort_keys=True),flush=True)
            except ValueError:
                pass
        elif "ERROR:" in line:
            # No error details or customer data. Only specific, reviewed static guard messages.
            known=["Payment confirmation RPC differs from reviewed baseline; stop migration",
                   "Housekeeping baseline changed; stop release and review",
                   "P26: LIVE housekeeping contract drift",
                   "B25 Closing baseline changed: STOP and review",
                   "LIVE reservation or package calculator contract drift",
                   "LIVE POS58 catalog drift: stop and review",
                   "Unexpected direct receipt write grant",
                   "Unexpected legacy status constraint"]
            msg=line.split("ERROR:",1)[1].strip()
            print("B25_SQL_ERROR:",msg if msg in known else "OTHER_POSTGRES_ERROR_PRIVATE",flush=True)
    return result.returncode

def main():
    if len(sys.argv)<3:
        sys.exit("Usage: helper.py LOCAL_V5.py [original restore arguments]")
    wrapper=pathlib.Path(sys.argv[1])
    source=wrapper.read_text(encoding="utf-8-sig")
    anchor="# Source code is the user's previously downloaded runner"
    if source.count(anchor)!=1 or "LOCAL_TARGETED_ACL: PASS" not in source:
        sys.exit("STOP: Expected targeted-ACL v5 wrapper")
    injection = """patch('        for file in MIGRATION_PATHS:\\n            replay.extend(["-f",str(file)])\\n        replay_log = tmp / \\'migration-replay.log\\'\\n        if run_tool(replay, local_env, 600, replay_log) != 0:', '''        replay_log = tmp / 'migration-replay.log'
        if REPLAY_EXACT(replay, MIGRATION_PATHS, local_env, replay_log) != 0:''')
"""
    source=source.replace(anchor,injection+"\n"+anchor,1)
    old="'safe_error':safe_error})"
    if source.count(old)!=1:
        sys.exit("STOP: Expected wrapper globals")
    source=source.replace(old,"'safe_error':safe_error,'REPLAY_EXACT':REPLAY_EXACT})",1)
    # Validate all seven local files before performing restore.
    args=sys.argv[2:]
    folder=pathlib.Path(args[args.index("--migrations")+1])
    for name in PINNED:
        canonical_sql(folder/name)
    print("B25_SOURCE_BYTES_VERIFIED: 7/7 PASS",flush=True)
    sys.argv=[str(wrapper),*args]
    exec(compile(source,str(wrapper),"exec"),{"__name__":"__main__","__file__":str(wrapper),"REPLAY_EXACT":replay_exact})

if __name__=="__main__":
    main()
