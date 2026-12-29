"""Hound mode from start to finish: the first call, a broken promise, the review letter, and a paper the family has to send.
Reads with the real models. No phone rings: this stands in for Sarvam's calling service, like chat_test.py.

python3 scripts/hound_test.py
"""
import datetime, http.cookiejar, json, secrets, subprocess, sys, threading, time, urllib.error, urllib.request, uuid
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
def f(n): return (n, open('samples/' + n, 'rb').read())
def turn(me, title, *form, want=(), avoid=()):
    before = {l['id'] for l in me.chat()['lines']}; t = time.time(); st, r = me('POST', '/api/chat', form=list(form)); c = me.chat(); new = [l for l in c['lines'] if l['id'] not in before]
    said = '\n'.join(l['text'] for l in new if not l['mine']); buttons = [b['id'] for l in new for b in l['buttons']]
    print(f'\n=== {title} ({time.time() - t:.1f}s)\n{said}\n{buttons}'); ok(f'{title}: answered', st == 200 and said, (st, r))
    for w in want: ok(f'{title}: has {w}', w.lower() in said.lower() or w in buttons, said)
    for a in avoid: ok(f'{title}: no {a}', a.lower() not in said.lower() and a not in buttons, said)
    return new, c

PEOPLE = {f'91700{i}' + str(secrets.randbelow(10**6)).zfill(6): name for i, name in ((1, 'live'), (2, 'late'), (3, 'letter'), (4, 'paper'), (5, 'manager'))}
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

def live(me, phone):
    cid = claim(me, 'discharge'); sql(f"update people set case_id = '{cid}' where phone = '{phone}'")
    turn(me, 'live: asks for it in words', ('claim', cid), ('text', 'Papa ki chhutti ruki hui hai, hound mode chalu karo'), want=['hound:on', '8']); ok('live: words alone start nothing', not is_on(cid) and not mine(phone))
    turn(me, 'live: taps the button', ('claim', cid), ('tap', 'hound:on'), want=['hound:off', 'Hound mode']); until('live: the first call goes out', lambda: len(mine(phone)) == 1)
    c = mine(phone)[0]; ok('live: the insurer, and firmly', 'Bharat' in c['desk_name'] and 'Be firm' in c['situation'] and 'Never shout' in c['situation'], c)
    answer(c, 'received', 'हाँ, मिल गई है, एक घंटा पहले', yes_or_no='yes', minutes_ago='60')
    r = answer(c, 'decision', 'नहीं, अभी approve नहीं हुआ है', yes_or_no='no'); ok('live: then what is holding it up', r['next_topic'] == 'waiting_for' and 'Name the paper' in r['say_next'], r)
    r = answer(c, 'waiting_for', 'नहीं, कुछ नहीं चाहिए', yes_or_no='no'); r = answer(c, 'decision_by', 'हो जाएगा जल्दी'); ok('live: "soon" is not an answer', r['next_topic'] == 'decision_by' and 'not an answer' in r['say_next'], r)
    r = answer(c, 'decision_by', 'दो घंटे में हो जाएगा', minutes_from_now='120'); ok('live: then who has the file', r['next_topic'] == 'owner', r)
    r = answer(c, 'owner', 'File Kavita madam ke paas hai', detail='Kavita'); ok('live: asks if it is right, with no goodbye', r['next_topic'] == 'confirm' and 'Is all of this right' in r['say_next'] and 'end the call' not in r['say_next'], r)
    r = answer(c, 'confirm', 'हाँ, सही है।', yes_or_no='yes'); ok('live: then says when it calls again', r['next_topic'] == 'none' and 'call again soon after' in r['say_next'], r)
    Who()('POST', '/api/agent/ended', {'call_token': c['call_token']}); until('live: the family hears, and can stop it', lambda: 'Kavita' in last(me)['text'] and [b['id'] for b in last(me)['buttons']] == ['hound:off'], 40)
    page = me('GET', f'/cases/{cid}')[1].decode(); ok('live: the claim page shows the next call', 'Next call to the insurer' in page and 'Kavita' in page)
    stranger = Who(); ok('live: nobody else can start or stop it', do(stranger, cid, on=False)[0] in (401, 403, 404) and is_on(cid))
    turn(me, 'live: stops it', ('claim', cid), ('tap', 'hound:off'), want=['Hound mode']); ok('live: it is off', not is_on(cid)); time.sleep(17); ok('live: and no more calls', len(mine(phone)) == 1)

def late(me, phone):
    cid = claim(me, 'discharge'); add(cid, 300, {'type': 'hound.on'})
    past_call(cid, 299, [('received', {'yes': True}), ('received_at', {'at': ago(320), 'timeBasis': 'clock'}), ('decision', {'yes': False}), ('decision_by', {'at': ago(100), 'timeBasis': 'clock'})])
    past_call(cid, 95, [('decision', {'yes': False}), ('decision_by', {'at': ago(30), 'timeBasis': 'clock'}), ('owner', {'text': 'Kavita'})])
    sql(f"update cases set hound_phone = '+{phone}', told_event = (select max(id) from events where case_id = '{cid}') where id = '{cid}'"); until('late: it calls by itself after a broken promise', lambda: len(mine(phone)) == 1, 45)
    c = mine(phone)[0]; print('   opens with:', c['first_question']); ok('late: opens with the promise they broke', 'You told us it would be decided by' in c['first_question'] and c['first_topic'] == 'decision', c['first_question']); ok('late: this is call 3', 'call number 3' in c['situation'], c['situation'])
    answer(c, 'decision', 'अभी नहीं हुआ', yes_or_no='no'); answer(c, 'waiting_for', 'कुछ नहीं चाहिए', yes_or_no='no'); r = answer(c, 'decision_by', 'पाँच मिनट में', minutes_from_now='5'); ok('late: now the senior', r['next_topic'] == 'senior', r)
    r = answer(c, 'senior', 'मैं एक घंटे में सेटल कर दूँगा इसको।', detail='will settle in one hour', minutes_from_now='60'); ok('late: a promise is not a senior', r['next_topic'] == 'senior' and 'name of your senior' in r['say_next'], r)
    r = answer(c, 'senior', 'Mr Deshpande se baat kijiye', detail='Mr Deshpande'); ok('late: now a complaint', r['next_topic'] == 'complaint', r)
    r = answer(c, 'complaint', 'complaint number 7 7 1 2', reference='7712'); ok('late: reads it all back', r['next_topic'] == 'confirm' and all(x in r['say_next'] for x in ('Deshpande', '7712')), r)
    answer(c, 'decision', 'रुकिए, हाँ, अभी approve हो गया है', yes_or_no='yes'); Who()('POST', '/api/agent/ended', {'call_token': c['call_token']})
    until('late: it ends by itself once approved', lambda: not is_on(cid), 40); until('late: the family hears it is approved', lambda: 'approv' in last(me)['text'].lower(), 20); ok('late: with nothing to stop', [b['id'] for b in last(me)['buttons']] == [], last(me)); ok('late: one missed promise, not a flood', sql(f"select count(*) from events where case_id = '{cid}' and body->>'type' = 'hound.off'") == '1')

def letter(me, phone):
    cid = claim(me, 'rejected'); st, r = do(me, cid, on=True); ok('letter: needs the rejection letter first', st == 400 and 'letter' in r['error'], r)
    st, r = me('POST', f'/api/cases/{cid}/papers', form=[('file', f('rejection-letter.jpg'))]); ok('letter: reads it', r.get('kind') == 'rejection_letter', r); cid = r.get('caseId', cid)
    add(cid, 6 * 1440, {'type': 'hound.on'}); past_call(cid, 6 * 1440 - 1, [('review', {'yes': True}), ('review_to', {'text': 'the grievance team'})])
    add(cid, 5 * 1440, {'type': 'letter.sent', 'letterId': 'x', 'kind': 'review', 'on': ago(5 * 1440)[:10]}); sql(f"update cases set hound_phone = '+{phone}' where id = '{cid}'")
    until('letter: it presses for the answer', lambda: len(mine(phone)) == 1, 45); c = mine(phone)[0]; print('   opens with:', c['first_question']); ok('letter: asks if it arrived', c['first_topic'] == 'received' and 'review letter on' in c['first_question'], c)
    r = answer(c, 'received', 'हाँ, मिल गया है', yes_or_no='yes'); ok('letter: then the decision', r['next_topic'] == 'decision', r); r = answer(c, 'decision', 'नहीं, अभी नहीं', yes_or_no='no'); r = answer(c, 'waiting_for', 'नहीं, कुछ नहीं', yes_or_no='no'); r = answer(c, 'review_by', 'सात दिन में', minutes_from_now=''); ok('letter: a number of days', r['next_topic'] == 'owner', r)
    Who()('POST', '/api/agent/ended', {'call_token': c['call_token']}); until('letter: the family hears about the letter', lambda: '7' in last(me)['text'] and last(me)['buttons'] and last(me)['buttons'][0]['id'] == 'hound:off', 40); print('  ', last(me)['text'])
    me('POST', f'/api/cases/{cid}/do', {'do': 'outcome', 'result': 'paid', 'amount': '100000'}); until('letter: paid, so it ends', lambda: not is_on(cid), 40)

def paper(me, phone):
    cid = claim(me, 'stay'); ok('paper: not during a hospital stay', do(me, cid, on=True)[0] == 400); me('POST', f'/api/cases/{cid}/do', {'do': 'kind', 'kind': 'discharge'})
    add(cid, 60, {'type': 'hound.on'}); past_call(cid, 59, [('received', {'yes': True}), ('decision', {'yes': False}), ('waiting_for', {'yes': True, 'text': 'implant invoice', 'from': 'family'})]); sql(f"update cases set hound_phone = '+{phone}' where id = '{cid}'")
    page = me('GET', f'/cases/{cid}')[1].decode(); ok('paper: the page says what to send', 'Send the insurer this paper' in page and 'implant invoice' in page and 'I have sent it' in page); time.sleep(18); ok('paper: it does not call until the paper is sent', not mine(phone))
    ok('paper: sent', do(me, cid, on=True)[0] == 200); until('paper: it goes on', lambda: len(mine(phone)) == 1); c = mine(phone)[0]; ok('paper: as the second call', 'call number 2' in c['situation'], c)
    sql(f"delete from members where case_id = '{cid}'"); Who()('POST', '/api/agent/ended', {'call_token': c['call_token']}); ok('paper: stopping is in the timeline', sql(f"select count(*) from events where case_id = '{cid}' and body->>'type' = 'hound.on'") == '2'); sql(f"delete from cases where id = '{cid}'")

def manager(me, phone):
    """What was said on the real test call of 29 December 2026."""
    cid = claim(me, 'discharge'); add(cid, 200, {'type': 'hound.on'}); past_call(cid, 199, [('received', {'yes': True}), ('received_at', {'at': ago(200), 'timeBasis': 'clock'}), ('decision', {'yes': False}), ('decision_by', {'at': ago(30), 'timeBasis': 'clock'})])
    sql(f"update cases set hound_phone = '+{phone}' where id = '{cid}'"); until('manager: it calls', lambda: len(mine(phone)) == 1, 45); c = mine(phone)[0]
    answer(c, 'decision', 'नहीं, अभी तो नहीं हुआ।', yes_or_no='no'); r = answer(c, 'waiting_for', 'अब मुझे पता नहीं, चेक करना पड़ेगा।'); ok('manager: not knowing is not an answer', r['next_topic'] == 'waiting_for', r)
    r = answer(c, 'waiting_for', 'हमारे मैनेजर से बात करिए अब आप।', detail='talk to the manager'); ok('manager: asks for the manager at once', r['next_topic'] == 'senior' and 'name' in r['say_next'] and 'number' in r['say_next'] and 'not an answer' not in r['say_next'], r)
    r = answer(c, 'senior', 'राव सर हैं, एक्सटेंशन दो सौ चार, 204', detail='Mr Rao, extension 204'); ok('manager: then a time', r['next_topic'] == 'decision_by', r)
    r = answer(c, 'decision_by', 'अच्छा, 1 घंटे बाद।', minutes_from_now='60'); ok('manager: then who has the file', r['next_topic'] == 'owner', r)
    r = answer(c, 'owner', 'मैं ही कर रहा हूँ।', detail='current agent is handling it'); ok('manager: "I am" is not a name', r['next_topic'] == 'owner' and 'your own name' in r['say_next'], r)
    r = answer(c, 'owner', 'सुरेश।', detail='Suresh'); ok('manager: reads back both names', r['next_topic'] == 'confirm' and 'Suresh' in r['say_next'] and 'Rao' in r['say_next'] and 'current agent' not in r['say_next'], r)
    r = answer(c, 'confirm', 'एक मिनट, देखता हूँ।'); ok('manager: waits while they check', r['next_topic'] == 'confirm' and 'you will wait' in r['say_next'], r)
    r = answer(c, 'confirm', 'नहीं, यह सही नहीं है।', yes_or_no='no'); ok('manager: asks which detail', r['next_topic'] == 'which_detail' and 'Which detail is wrong' in r['say_next'], r)
    r = answer(c, 'which_detail', 'नाम।'); ok('manager: asks for the right name', r['next_topic'] == 'owner' and 'right name' in r['say_next'], r)
    r = answer(c, 'owner', 'मेरा नाम सुरेश नहीं, महेश है।', detail='Mahesh'); ok('manager: reads the new name back', r['next_topic'] == 'confirm' and 'Mahesh' in r['say_next'] and 'Suresh' not in r['say_next'], r)
    r = answer(c, 'confirm', 'नहीं, मेरा नाम महेश शर्मा है।', yes_or_no='no', detail='Mahesh Sharma'); ok('manager: takes a correction in one go', r['next_topic'] == 'confirm' and 'Mahesh Sharma' in r['say_next'], r)
    r = answer(c, 'confirm', 'जी, ठीक है।', yes_or_no='yes'); ok('manager: only now says goodbye', r['next_topic'] == 'none' and 'end the call' in r['say_next'], r)
    Who()('POST', '/api/agent/ended', {'call_token': c['call_token']}); until('manager: the family gets both names', lambda: 'Mahesh Sharma' in last(me)['text'] and 'Rao' in last(me)['text'], 40)

names = {'live': live, 'late': late, 'letter': letter, 'paper': paper, 'manager': manager}
try:
    ready = [(names[n], person(p), p) for p, n in PEOPLE.items()]
    with ThreadPoolExecutor(5) as pool:
        for job in [pool.submit(j, w, p) for j, w, p in ready]:
            if job.exception(): ok(f'stopped: {job.exception()!r}', False)
finally:
    them = ', '.join(f"'{p}'" for p in PEOPLE); sql(f"delete from cases where id in (select case_id from members where phone in ({them}))"); sql(f"delete from people where phone in ({them})"); sql("delete from call_days where key = 'sms:all'")
print('\nAll passed' if not fails else f'\n{fails} failed'); sys.exit(bool(fails))
