"""One person does everything in the app, and never touches WhatsApp. Reads with the real models. Sends no SMS.
Stands in for Sarvam's calling service, so no phone rings. Needs the local app with SMS_MODE=test and SARVAM_APPS_BASE=http://127.0.0.1:3298.

python3 scripts/chat_test.py
"""
import hashlib, hmac, http.cookiejar, json, secrets, subprocess, sys, threading, time, urllib.error, urllib.request, uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
B = 'http://localhost:3220'; fails = 0
ENV = dict(l.strip().split('=', 1) for l in open('.env') if '=' in l and not l.startswith('#'))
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
        if to != '+' + P: return self.out(503, {})
        i = f'test-{uuid.uuid4().hex}'; rung.append({'id': i, 'to': to, 'at': time.time(), **b['app_config']['agent_variables']}); self.out(200, {'attempt_id': i})
def until(what, test, seconds=30):
    end = time.time() + seconds
    while time.time() < end:
        if test(): return ok(what, True)
        time.sleep(.5)
    ok(what, False, 'waited in vain')
def f(n): return (n, open('samples/' + n, 'rb').read())
def turn(title, *form, want=(), avoid=()):
    before = {l['id'] for l in me.chat()['lines']}; t = time.time(); st, r = me('POST', '/api/chat', form=list(form)); c = me.chat(); new = [l for l in c['lines'] if l['id'] not in before]
    said = '\n'.join(l['text'] for l in new if not l['mine']); buttons = [b['id'] for l in new for b in l['buttons']]
    print(f'\n=== {title} ({time.time() - t:.1f}s)\n{said}\n{buttons}'); ok(f'{title}: answered', st == 200 and said, (st, r))
    for w in want: ok(f'{title}: has {w}', w.lower() in said.lower() or w in buttons, said)
    for a in avoid: ok(f'{title}: no {a}', a.lower() not in said.lower() and a not in buttons, said)
    return new, c

P, Q = (f'91700{i}' + str(secrets.randbelow(10**6)).zfill(6) for i in (8, 9)); me, other, guest = Who(), Who(), Who()
threading.Thread(target=ThreadingHTTPServer(('127.0.0.1', 3298), Phones).serve_forever, daemon=True).start()
try:
    ok('no sign-in, no chat', me('POST', '/api/chat', form=[('text', 'hi')])[0] in (401, 403)); guest('POST', '/api/session/sample'); ok('no chat for a guest', guest('POST', '/api/chat', form=[('text', 'hi')])[0] == 403 and guest('GET', '/api/chat/live')[0] == 404)
    ok('signs in with an SMS code', me.sign_in(P)); ok('must agree first', me('POST', '/api/chat', form=[('text', 'hi')])[0] == 403); ok('agrees', me('POST', '/api/me', {'name': 'Test Chat'})[0] == 200)
    ok('an empty chat', me.chat()['lines'] == [] and 'Start with the health insurance card' in me('GET', '/chat')[1].decode())
    turn('1 taps a start button', ('claim', 'new'), ('tap', 'kind:discharge'), want=['card:no'])
    wav = subprocess.run(['ffmpeg', '-v', 'error', '-i', 'samples/voice-note-hindi.ogg', '-ar', '16000', '-ac', '1', '-f', 'wav', 'pipe:1'], capture_output=True, check=True).stdout
    new, c = turn('2 voice note', ('claim', c0 if (c0 := me.chat()['current']) else 'new'), ('audio', ('voice.wav', wav)), want=['Ramesh Kumar', 'call:both'])
    note = next((l for l in new if l['kind'] == 'voice'), {}); ok('the voice note is kept, with its words', note.get('fileId') and len(note['text']) > 20, new); ok('it can be played', me('GET', f"/api/files/{note.get('fileId')}")[0] == 200)
    ok('one claim so far', len(c['claims']) == 1, c['claims']); cid = c['current']
    new, _ = turn('3 two photos at once', ('claim', cid), ('file', f('health-card.jpg')), ('file', f('final-bill.jpg')), want=['call:both']); ok('both papers are in the chat', len([l for l in new if l['kind'] == 'paper' and l['fileId']]) == 2, new)
    ok('it says whose phone rings', any(x in new[-1]['text'] for x in ('own phone', 'अपना', 'apna')), new[-1]['text'])
    snap = lambda: json.loads(next(l for l in me.o.open(B + f'/api/cases/{cid}/live', timeout=20) if l.startswith(b'data: '))[6:])
    s = snap(); ok('the phones to ring are only their own', [p['own'] for p in s['phones']] == [True] and s['chat'], s['phones'])
    turn('4 says yes', ('claim', cid), ('tap', 'call:both'), want=['hospital desk']); ok('one phone, so one call at a time', len(rung) == 1 and 'City Care' in rung[0]['desk_name'], rung); ok('the second desk is next', snap()['queued'] == ['insurer'])
    # the desks answer as the voice agent would report them
    seen = len(me.chat()['lines']); me('POST', '/api/agent/answer', {'call_token': rung[0]['call_token'], 'topic': 'sent', 'said': 'हाँ, 2:10 पर भेज दिया, reference 4471', 'yes_or_no': 'yes', 'clock_time': '2:10 pm', 'reference': '4471'})
    time.sleep(5); ok('it waits while they talk', len(rung) == 1); over = time.time(); me('POST', '/api/agent/ended', {'call_token': rung[0]['call_token']})
    until('then the phone rings for the insurer', lambda: len(rung) == 2 and 'Bharat' in rung[1]['desk_name']); ok('after a short pause', rung[-1]['at'] - over > 10, rung[-1]['at'] - over); ok('no result between the two calls', len(me.chat()['lines']) == seen)
    me('POST', '/api/agent/answer', {'call_token': rung[1]['call_token'], 'topic': 'received', 'said': 'नहीं, हमें कुछ नहीं मिला', 'yes_or_no': 'no'}); me('POST', '/api/agent/ended', {'call_token': rung[1]['call_token']})
    until('5 told after both calls', lambda: len(me.chat()['lines']) > seen, 15); time.sleep(2); lines = me.chat()['lines'][seen:]; print('\n'.join(l['text'] for l in lines)); ok('5 told once, with the finding', len(lines) == 1 and '4471' in lines[0]['text'], lines)
    st, r = me('GET', f"/api/chat/{lines[-1]['id']}/voice"); ok('an answer can be heard', st == 200 and r[:4] == b'OggS', st)
    # nobody picks up the first call, so the phone is left alone
    seen = len(me.chat()['lines']); st, r = me('POST', f'/api/cases/{cid}/calls', {'calls': [{'desk': 'hospital', 'phone': 0}, {'desk': 'insurer', 'phone': 0}]}); ok('calls from the claim screen too', st == 200 and len(rung) == 3, r)
    attempts.append({'attempt_id': rung[2]['id'], 'connectivity_status': 'no_answer'}); me('POST', f"/api/sarvam/call-ended?t={rung[2]['call_token']}", {})
    until('told that nobody answered', lambda: len(me.chat()['lines']) > seen, 25); ok('the second desk was not rung', len(rung) == 3 and snap()['queued'] == []); print(me.chat()['lines'][-1]['text'])
    new, c = turn('6 a new claim, in English', ('claim', 'new'), ('file', f('rejection-letter.jpg')), want=['4.1']); second = c['current']; ok('it is a second claim', second != cid and len(c['claims']) == 2, c['claims'])
    # the card first: a new claim that starts with nothing but a card laid out like a TPA's, with rules on the back
    new, c = turn('6b the card starts a claim', ('claim', 'new'), ('file', f('health-card-tpa.jpg')), want=['Meena Suresh Joshi', 'Bharat Health', 'Sahayak', 'SHK5-0000000003', 'kind:discharge']); third = c['current']; ok('the card is kept, in its own claim', third not in (cid, second) and any(l['kind'] == 'paper' and l['fileId'] for l in new), new)
    turn('6c then what happened', ('claim', third), ('tap', 'kind:discharge'), avoid=['card:no'], want=['hospital'])
    # nobody else
    other.sign_in(Q); other('POST', '/api/me', {'name': 'Test Other'}); ok('someone else sees nothing', other.chat() == {'claims': [], 'current': None, 'lines': []}); ok('nor writes on this claim', other('POST', '/api/chat', form=[('claim', cid), ('text', 'hello')])[0] == 403)
    ok('nor hears it', other('GET', f"/api/chat/{lines[-1]['id']}/voice")[0] == 404 and other('GET', f"/api/files/{note.get('fileId')}")[0] == 404)
    for what, form, want in (('a fake photo', ('file', ('a.jpg', b'no')), 415), ('a fake recording', ('audio', ('a.wav', b'no')), 415), ('nothing', ('text', '  '), 400), ('a made-up tap', ('tap', "x'; drop"), 400)): ok(f'{what} is refused', me('POST', '/api/chat', form=[('claim', cid), form])[0] == want)
    turn('7 asks to delete', ('claim', second), ('text', 'please delete all my papers'), want=['delete:yes']); turn('8 deletes', ('claim', second), ('tap', 'delete:yes')); left = [l for l in me.chat()['lines'] if l['caseId'] == second]
    ok('the photo is gone from the chat too', not any(l['kind'] == 'paper' for l in left) and not any('4.1' in l['text'] for l in left) and sql(f"select count(*) from files where case_id = '{second}'") == '0', left)
    ok('the first claim keeps its papers', sql(f"select count(*) from files where case_id = '{cid}'") == '3')
    sql(f"insert into chats (phone, mine, text) select '{P}', true, 'x' from generate_series(1, 80)"); ok('a flood is stopped', me('POST', '/api/chat', form=[('text', 'hi')])[0] == 429)
finally:
    sql(f"delete from cases where id in (select case_id from members where phone in ('{P}', '{Q}'))"); sql(f"delete from people where phone in ('{P}', '{Q}')"); sql("delete from call_days where key = 'sms:all'")
print('\nAll passed' if not fails else f'\n{fails} failed'); sys.exit(bool(fails))
