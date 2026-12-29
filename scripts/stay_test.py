"""A hospital stay from the first paper to a stuck discharge, and another to a refused claim. Reads with the real models. Sends no SMS and places no call.

python3 scripts/stay_test.py
"""
import http.cookiejar, json, secrets, subprocess, sys, time, urllib.error, urllib.request, uuid
from concurrent.futures import ThreadPoolExecutor
B = 'http://localhost:3220'; fails = 0
def ok(what, good, seen=''):
    global fails; fails += not good; print(('ok   ' if good else 'FAIL ') + what, '' if good else str(seen)[:600], flush=True)
def sql(q): return subprocess.run(['docker', 'exec', 'claimbuddy-dev-db-1', 'psql', '-U', 'claimbuddy', '-qtAc', q], capture_output=True, text=True, check=True).stdout.strip()
class Who:
    def __init__(s): s.o = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
    def __call__(s, method, path, body=None, form=None):
        h = {}; data = None if body is None else json.dumps(body).encode()
        if form:
            b = uuid.uuid4().hex; data = b''
            for k, v in form:
                name, raw = v if isinstance(v, tuple) else (None, v.encode())
                data += f'--{b}\r\nContent-Disposition: form-data; name="{k}"{f"; filename={chr(34)}{name}{chr(34)}" if name else ""}\r\n\r\n'.encode() + raw + b'\r\n'
            data += f'--{b}--\r\n'.encode(); h['Content-Type'] = f'multipart/form-data; boundary={b}'
        try: r = s.o.open(urllib.request.Request(B + path, data, h, method=method), timeout=110); st = r.status
        except urllib.error.HTTPError as e: r, st = e, e.code
        raw = r.read()
        try: return st, json.loads(raw)
        except ValueError: return st, raw
    def chat(s):
        for line in s.o.open(B + '/api/chat/live', timeout=20):
            if line.startswith(b'data: '): return json.loads(line[6:])
    def sign_in(s, phone):
        sql(f"delete from codes where phone = '{phone}'"); return s('PUT', '/api/session/code', {'phone': phone, 'code': s('POST', '/api/session/code', {'phone': phone})[1]['test']})[0] == 200
def f(n): return (n, open('samples/' + n, 'rb').read())
def turn(me, title, *form, want=(), avoid=()):
    before = {l['id'] for l in me.chat()['lines']}; t = time.time(); st, r = me('POST', '/api/chat', form=list(form)); c = me.chat(); new = [l for l in c['lines'] if l['id'] not in before]
    said = '\n'.join(l['text'] for l in new if not l['mine']); buttons = [b['id'] for l in new for b in l['buttons']]
    print(f'\n=== {title} ({time.time() - t:.1f}s)\n{said}\n{buttons}'); ok(f'{title}: answered', st == 200 and said, (st, r))
    for w in want: ok(f'{title}: has {w}', w.lower() in said.lower() or w in buttons, said)
    for a in avoid: ok(f'{title}: no {a}', a.lower() not in said.lower() and a not in buttons, said)
    return c['current']
def case(cid, what): return sql(f"select {what} from cases where id = '{cid}'")
def person(phone, name): w = Who(); ok(f'{name} signs in', w.sign_in(phone) and w('POST', '/api/me', {'name': name})[0] == 200); return w

def stuck(me):
    """Card, papers over the days, then the discharge gets stuck."""
    cid = turn(me, 'A1 going to hospital', ('claim', 'new'), ('tap', 'kind:stay'), want=['within 24 hours', 'card:no'])
    turn(me, 'A2 card and prescription', ('claim', cid), ('file', f('health-card-tpa.jpg')), ('file', f('prescription-meena.jpg')), want=['SHK5-0000000003', 'Advice for admission', '2 of the 7', 'policy'], avoid=['call:both'])
    turn(me, 'A3 X-ray and chemist', ('claim', cid), ('file', f('xray-report-meena.jpg')), ('file', f('receipt-meena.jpg')), want=['X-ray report', '5,840', '4 of the 7'])
    ok('a lab or a chemist is not the hospital', case(cid, 'hospital_name') == '', case(cid, 'hospital_name'))
    turn(me, 'A4 approval letter', ('claim', cid), ('file', f('approval-letter-meena.jpg')), want=['2,10,000'], avoid=['rejected', 'call:both']); ok('the hospital is known, or they are asked to check it', 'City Care' in case(cid, 'hospital_name') or 'City Care' in me.chat()['lines'][-1]['text']); ok('still a stay', case(cid, 'kind') == 'stay')
    st, r = me('POST', f'/api/cases/{cid}/calls', {'calls': [{'desk': 'hospital', 'phone': 0}]}); ok('nobody is phoned during a stay', 'errors' in r and r['errors'], r)
    st, page = me('GET', f'/cases/{cid}'); ok('the claim page opens', st == 200 and b'main papers' in page)
    st, pdf = me('GET', f'/api/cases/{cid}/papers/pdf'); ok('all papers in one PDF', st == 200 and pdf[:5] == b'%PDF-' and len(pdf) > 300_000, st); ok('not for anyone else', Who()('GET', f'/api/cases/{cid}/papers/pdf')[0] in (401, 403, 404))
    known = bool(case(cid, 'hospital_name'))  # a name we could not read clearly is asked for, never guessed
    after = turn(me, 'A5 it gets stuck', ('claim', cid), ('text', 'Aai has been ready to go home since morning but the insurance approval has not come'), want=['5 papers', 'call:both' if known else 'Which hospital'], avoid=['separate'])
    if not known: turn(me, 'A5b names the hospital', ('claim', cid), ('text', 'City Care Hospital'), want=['call:both'])
    ok('the same claim goes on', after == cid and case(cid, 'kind') == 'discharge')
    ok('a tap by mistake can be undone', me('POST', f'/api/cases/{cid}/do', {'do': 'kind', 'kind': 'stay'})[0] == 200 and case(cid, 'kind') == 'stay')
    ok('and one tap moves it on', me('POST', f'/api/cases/{cid}/do', {'do': 'kind', 'kind': 'discharge'})[0] == 200 and case(cid, 'kind') == 'discharge')

def refused(me):
    """Papers kept during a stay answer the letter that says one is missing."""
    st, r = me('POST', '/api/cases', {'kind': 'stay', 'patientName': 'Sunita Kumar', 'hospitalName': '', 'insurerName': 'Bharat Health Insurance'}); cid = r['id']; ok('a stay from the form', st == 200, r)
    with ThreadPoolExecutor(3) as pool: got = list(pool.map(lambda n: me('POST', f'/api/cases/{cid}/papers', form=[('file', f(n))]), ['operation-notes-sunita.jpg', 'discharge-summary.pdf', 'policy-bharat.pdf']))
    ok('three papers, each known for what it is', [g[1].get('kind') for g in got] == ['hospital_record', 'discharge_summary', 'policy'], got)
    after = turn(me, 'B1 the letter comes', ('claim', cid), ('file', f('rejection-letter.jpg')), want=['3 papers', '4.1', 'Operation notes', 'have:yes'], avoid=['separate case']); ok('the same claim, now rejected', after == cid and case(cid, 'kind') == 'rejected')
    ok('it cannot go back once a letter is here', me('POST', f'/api/cases/{cid}/do', {'do': 'kind', 'kind': 'stay'})[0] == 400)
    ok('a paper from elsewhere is refused', me('POST', f'/api/cases/{cid}/do', {'do': 'paper.have', 'name': 'x', 'fileId': str(uuid.uuid4())})[0] == 400)
    turn(me, 'B2 that is the paper', ('claim', cid), ('tap', 'have:yes'), want=['every paper the insurer said was missing'], avoid=['have:yes'])
    ok('it is noted', sql(f"select count(*) from events where case_id = '{cid}' and body->>'type' = 'paper.have'") == '1')

def words(me):
    cid = turn(me, 'C1 in Hindi', ('claim', 'new'), ('text', 'मम्मी को परसों operation के लिए भर्ती कराना है। Insurance के लिए क्या करना होगा?'), want=['24']); ok('understood as a stay', case(cid, 'kind') == 'stay', case(cid, 'kind'))

people = [(f'91700{i}' + str(secrets.randbelow(10**6)).zfill(6), n, job) for i, n, job in ((6, 'Test Stuck', stuck), (7, 'Test Refused', refused), (5, 'Test Words', words))]
try:
    ready = [(person(p, n), job) for p, n, job in people]
    with ThreadPoolExecutor(3) as pool:
        for job in [pool.submit(j, w) for w, j in ready]:
            if job.exception(): ok(f'stopped: {job.exception()!r}', False)
finally:
    mine = ', '.join(f"'{p}'" for p, _, _ in people)
    sql(f"delete from cases where id in (select case_id from members where phone in ({mine}))"); sql(f"delete from people where phone in ({mine})"); sql("delete from call_days where key = 'sms:all'")
print('\nAll passed' if not fails else f'\n{fails} failed'); sys.exit(bool(fails))
