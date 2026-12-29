"""The demo in docs/demo-case: a new claim from the card and the policy, then one call to the insurer in Hound mode, from the bar in the chat.
Reads with the real models. No phone rings.

python3 scripts/demo_case_test.py
"""
import datetime, http.cookiejar, json, re, secrets, subprocess, sys, threading, time, urllib.error, urllib.request, uuid
from concurrent.futures import ThreadPoolExecutor
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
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
rung, attempts = [], []
class Phones(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def out(self, st, body): body = json.dumps(body).encode(); self.send_response(st); self.send_header('Content-Type', 'application/json'); self.send_header('Content-Length', str(len(body))); self.end_headers(); self.wfile.write(body)
    def do_GET(self): self.out(200, {'items': attempts})
    def do_POST(self):
        b = json.loads(self.rfile.read(int(self.headers['Content-Length']))); to = b['user_config']['user_phone_number']
        if to.lstrip('+') not in PEOPLE: return self.out(503, {})
        i = f'test-{uuid.uuid4().hex}'; rung.append({'id': i, 'to': to, 'at': time.time(), **b['app_config']['agent_variables']}); self.out(200, {'attempt_id': i})
def until(what, test, seconds=30):
    end = time.time() + seconds
    while time.time() < end:
        if test(): return ok(what, True)
        time.sleep(.5)
    ok(what, False, 'waited in vain')
def f(n): return (n, open('docs/demo-case/' + n, 'rb').read())
def turn(me, title, *form, want=(), avoid=()):
    before = {l['id'] for l in me.chat()['lines']}; t = time.time(); st, r = me('POST', '/api/chat', form=list(form)); c = me.chat(); new = [l for l in c['lines'] if l['id'] not in before]
    said = '\n'.join(l['text'] for l in new if not l['mine']); buttons = [b['id'] for l in new for b in l['buttons']]
    print(f'\n=== {title} ({time.time() - t:.1f}s)\n{said}\n{buttons}'); ok(f'{title}: answered', st == 200 and said, (st, r))
    for w in want: ok(f'{title}: has {w}', w.lower() in said.lower() or w in buttons, said)
    for a in avoid: ok(f'{title}: no {a}', a.lower() not in said.lower() and a not in buttons, said)
    return new, c

PEOPLE = {'917006' + str(secrets.randbelow(10**6)).zfill(6): 'demo'}
threading.Thread(target=ThreadingHTTPServer(('127.0.0.1', 3298), Phones).serve_forever, daemon=True).start()
def ago(minutes): return (datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(minutes=minutes)).strftime('%Y-%m-%dT%H:%M:%S.000Z')
def add(cid, minutes, body):
    text = json.dumps(body).replace("'", "''"); sql(f"insert into events (case_id, at, actor, door, body) values ('{cid}', '{ago(minutes)}', 'Test', 'call', '{text}')")
def past_call(cid, minutes, answers):
    k = str(uuid.uuid4()); add(cid, minutes, {'type': 'call.placed', 'callId': k, 'desk': 'insurer'})
    for topic, x in answers: add(cid, minutes - .2, {'type': 'call.answer', 'callId': k, 'desk': 'insurer', 'topic': topic, 'said': 'seeded', 'kind': 'answered', 'yes': None, 'text': None, 'at': None, 'timeBasis': None, 'from': None, **x})
    add(cid, minutes - 1, {'type': 'call.ended', 'callId': k, 'desk': 'insurer', 'outcome': 'talked', 'seconds': 60})
def mine(phone): return [r for r in rung if r['to'] == '+' + phone]
def person(phone): w = Who(); ok(f'{PEOPLE[phone]}: signs in', w.sign_in(phone) and w('POST', '/api/me', {'name': 'Test ' + PEOPLE[phone]})[0] == 200); return w
def claim(me, kind): return me('POST', '/api/cases', {'kind': kind, 'patientName': 'Ramesh Kumar', 'hospitalName': 'City Care Hospital', 'insurerName': 'Bharat Health Insurance'})[1]['id']
def do(me, cid, **x): return me('POST', f'/api/cases/{cid}/do', {'do': 'hound', **x})
def answer(call, topic, said, **x):
    st, r = Who()('POST', '/api/agent/answer', {'call_token': call['call_token'], 'topic': topic, 'said': said, **x}); print(f"   {topic}: {said}\n     -> {r['next_topic']}: {r['say_next']}"); return r
def last(me): return next(l for l in reversed(me.chat()['lines']) if not l['mine'])
def is_on(cid): return sql(f"select hound_phone is not null from cases where id = '{cid}'") == 't'

SAID = 'Mere papa ki chhutti subah ho gayi, City Care Hospital mein hain. Insurance ka approval abhi tak nahi aaya.'
def bar(me): c = me.chat(); return next(x for x in c['claims'] if x['id'] == c['current'])
def demo(me, phone):
    new, c = turn(me, 'card and policy', ('claim', 'new'), ('file', f('1-medical-id-card.jpg')), ('file', f('2-policy.pdf')), want=['Deshpande', 'Bharat'], avoid=['clearly', 'साफ़'])
    ok('the bar says what is missing', bar(me)['need'] == 'problem', bar(me)); cid = c['current']; ok('one claim, not two', len(c['claims']) == 1, c['claims'])
    turn(me, 'what happened', ('claim', cid), ('text', SAID), want=['call:both']); ok('now we can call', bar(me)['need'] is None and not bar(me)['hound'], bar(me)); ok('nobody was called yet', not mine(phone))
    turn(me, 'Hound mode on, then Call', ('claim', cid), ('tap', 'hound:on'), want=['hound:off']); until('the phone rings', lambda: len(mine(phone)) == 1); ok('the bar shows both', bar(me)['hound'] and bar(me)['calling'], bar(me))
    call = mine(phone)[0]; ok('the insurer, about this patient, and firmly', 'Bharat' in call['desk_name'] and 'Deshpande' in call['patient_name'].title() and 'Be firm' in call['situation'], call); print('   opens with:', call['first_question'])
    r = answer(call, 'received', 'Haan, ek ghanta pehle mil gayi hai.', yes_or_no='yes', minutes_ago='60'); ok('then approved or not', r['next_topic'] == 'decision', r)
    r = answer(call, 'decision', 'Nahi, abhi approve nahi hua.', yes_or_no='no'); ok('then what is holding it up', r['next_topic'] == 'waiting_for', r)
    r = answer(call, 'waiting_for', 'Kuch nahi, sab papers hain.', yes_or_no='no'); ok('then by when', r['next_topic'] == 'decision_by', r)
    r = answer(call, 'decision_by', 'Thodi der mein ho jayega.'); ok('"soon" is not an answer', r['next_topic'] == 'decision_by' and 'not an answer' in r['say_next'], r)
    r = answer(call, 'decision_by', 'Aadhe ghante mein ho jayega.', minutes_from_now='30'); ok('then who', r['next_topic'] == 'owner', r)
    r = r_back = answer(call, 'owner', 'Meera ma\'am ke paas hai.', detail='Meera'); ok('reads it back', r['next_topic'] == 'confirm' and 'Meera' in r['say_next'], r)
    r = answer(call, 'confirm', 'Haan, sahi hai.', yes_or_no='yes'); ok('says goodbye', r['next_topic'] == 'none', r)
    Who()('POST', '/api/agent/ended', {'call_token': call['call_token']}); until('the result is in the chat', lambda: 'Meera' in last(me)['text'], 40); print(last(me)['text']); said_by = re.search(r'decide by ([0-9:]+)', r_back['say_next']).group(1); ok('with the time they promised', said_by in last(me)['text'], (said_by, last(me)['text'])); ok('the bar is free again', bar(me)['hound'] and not bar(me)['calling'], bar(me))
    turn(me, 'Hound mode off', ('claim', cid), ('tap', 'hound:off')); ok('it is off', not bar(me)['hound'] and not is_on(cid))
    turn(me, 'one polite call', ('claim', cid), ('tap', 'call:insurer')); until('the phone rings again, on demand', lambda: len(mine(phone)) == 2); ok('politely', 'Be firm' not in mine(phone)[1]['situation'])

names = {'demo': demo}
try:
    ready = [(names[n], person(p), p) for p, n in PEOPLE.items()]
    with ThreadPoolExecutor(5) as pool:
        for job in [pool.submit(j, w, p) for j, w, p in ready]:
            if job.exception(): ok(f'stopped: {job.exception()!r}', False)
finally:
    them = ', '.join(f"'{p}'" for p in PEOPLE); sql(f"delete from cases where id in (select case_id from members where phone in ({them}))"); sql(f"delete from people where phone in ({them})"); sql("delete from call_days where key = 'sms:all'")
print('\nAll passed' if not fails else f'\n{fails} failed'); sys.exit(bool(fails))
