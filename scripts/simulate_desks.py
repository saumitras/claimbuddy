"""Plays both desks against the local app without phoning anyone. Needs `pnpm dev` and compose.dev.yml running.

python3 scripts/simulate_desks.py [seconds between replies]
python3 scripts/simulate_desks.py real    replays the first real two-desk call, word for word
"""
import json, secrets, subprocess, sys, time, urllib.request

BASE, PAUSE = 'http://localhost:3220', float(sys.argv[1]) if len(sys.argv) > 1 and sys.argv[1] != 'real' else 0


def sql(q):
    return subprocess.run(['docker', 'compose', '-f', 'compose.dev.yml', 'exec', '-T', 'db', 'psql', '-U', 'claimbuddy', '-qtAc', q],
                          check=True, capture_output=True, text=True).stdout.strip()


def say(token, **a):
    req = urllib.request.Request(BASE + '/api/agent/answer', json.dumps({'call_token': token, **a}).encode(), {'Content-Type': 'application/json'})
    t = time.time()
    out = json.load(urllib.request.urlopen(req))
    print(f'  "{a["said"]}"\n    -> {out["next_topic"]}: {out["say_next"]}  ({time.time() - t:.2f}s)')
    time.sleep(PAUSE)


urllib.request.urlopen(BASE + '/api/health').read()
case = sql("insert into cases (title, kind, patient_name, hospital_name, insurer_name) values ('Simulated', 'discharge', 'Ramesh Kumar', 'City Care Hospital', 'Bharat Health Insurance') returning id")
tokens = {}
for desk in ('hospital', 'insurer'):
    tokens[desk] = secrets.token_urlsafe(24)
    call = sql(f"insert into calls (case_id, desk, phone, token) values ('{case}', '{desk}', 'simulated-{desk}', '{tokens[desk]}') returning id")
    body = json.dumps({'type': 'call.placed', 'callId': call, 'desk': desk})
    sql(f"insert into events (case_id, actor, door, body) values ('{case}', 'ClaimBuddy', 'call', '{body}')")
print(f'{BASE}/cases/{case}')
h, i = tokens['hospital'], tokens['insurer']
time.sleep(PAUSE * 2)
if 'real' in sys.argv:
    print('Hospital')
    say(h, topic='sent', said='अभी तो थोड़ा टाइम लगेगा, 1 घंटा और लगेगा।', yes_or_no='no', minutes_from_now='60')
    say(h, topic='missing', said='अभी उनका।')
    say(h, topic='missing', said='अभी उनका पास्ट में जो क्लेम हुआ था, उसका रिकॉर्ड नहीं है मेरे पास।', paper='past claim record', detail='past claim record')
    say(h, topic='missing', said='नहीं, आपको भेजना होगा। हमारे पास रिकॉर्ड नहीं है आपका।', yes_or_no='no', detail='hospital does not have record, family needs to send')
    print('Insurer')
    say(i, topic='received', said='अभी तो नहीं मिली।', yes_or_no='no')
    say(i, topic='waiting_for', said='मुझे नहीं पता, आप बताइए।')
    sys.exit()
print('Hospital'); say(h, topic='sent', said='हाँ, भेज दिया है', yes_or_no='yes')
print('Insurer, with the voice model wrongly reporting a no'); say(i, topic='received', said='अभी busy हूँ, बाद में फोन कीजिए', yes_or_no='no', detail='user is busy')
print('Hospital'); say(h, topic='sent_at', said='1 घंटे पहले', clock_time='3:30 pm', minutes_ago='60')
print('Insurer'); say(i, topic='received', said='नहीं, हमारे पास कुछ नहीं आया', yes_or_no='no')
print('Hospital'); say(h, topic='reference', said='चार चार सात एक', reference='4471')
print('Insurer'); say(i, topic='check_reference', said='4471 सिस्टम में नहीं है', detail='not in the system')
print('Hospital'); say(h, topic='resend', said='अभी दोबारा भेज दिया', yes_or_no='yes', minutes_ago='0')
print('Insurer'); say(i, topic='received', said='हाँ, अभी मिल गया', yes_or_no='yes', minutes_ago='0')
