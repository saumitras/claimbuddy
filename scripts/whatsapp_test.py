"""Plays a family on WhatsApp against the local app. Stands in for Meta, so nothing reaches a real phone.
Reading is real: it uses Sarvam. Needs the app on port 3220 with WHATSAPP_GRAPH_BASE=http://127.0.0.1:3299.

python3 scripts/whatsapp_test.py
"""
import collections, concurrent.futures, hashlib, hmac, json, pathlib, queue, secrets, subprocess, sys, threading, time, urllib.error, urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

BASE = 'http://localhost:3220'
ENV = dict(l.strip().split('=', 1) for l in open('.env') if '=' in l and not l.startswith('#'))
FILES = {p.name: p.read_bytes() for p in pathlib.Path('samples').iterdir() if p.suffix in ('.jpg', '.ogg', '.pdf')}
FILES['junk.zip'] = b'PK'
MIME = {'jpg': 'image/jpeg', 'ogg': 'audio/ogg; codecs=opus', 'zip': 'application/zip', 'pdf': 'application/pdf'}
sent, fetched, failures = collections.defaultdict(queue.Queue), [], []


class Meta(BaseHTTPRequestHandler):
    def log_message(self, *a): pass

    def out(self, body, mime='application/json'):
        body = body if isinstance(body, bytes) else json.dumps(body).encode()
        self.send_response(200); self.send_header('Content-Type', mime); self.send_header('Content-Length', str(len(body))); self.end_headers(); self.wfile.write(body)

    def do_GET(self):
        name = self.path.rsplit('/', 1)[1]; mime = MIME[name.rsplit('.')[-1]]
        if self.path.startswith('/raw/'): return self.out(FILES[name], mime)
        fetched.append(name); self.out({'url': f'http://127.0.0.1:3299/raw/{name}', 'mime_type': mime, 'file_size': len(FILES[name])})

    def do_POST(self):
        raw = self.rfile.read(int(self.headers['Content-Length']))
        if self.path.endswith('/media'):
            return self.out({'id': 'uploaded'})
        b = json.loads(raw)
        out = sent[b.get('to')]
        if b.get('type') == 'audio': out.put(('voice', '', []))
        if b.get('type') == 'text': out.put(('text', b['text']['body'], []))
        if b.get('type') == 'interactive': out.put(('text', b['interactive']['body']['text'], [x['reply'] for x in b['interactive']['action']['buttons']]))
        self.out({'messages': [{'id': 'x'}]})


def post(messages, sign=True):
    raw = json.dumps({'entry': [{'changes': [{'value': {'metadata': {'phone_number_id': ENV['WHATSAPP_PHONE_NUMBER_ID']}, 'messages': messages}}]}]}).encode()
    sig = hmac.new(ENV['WHATSAPP_APP_SECRET'].encode(), raw, hashlib.sha256).hexdigest() if sign else '0' * 64
    try: return urllib.request.urlopen(urllib.request.Request(BASE + '/api/whatsapp', raw, {'x-hub-signature-256': 'sha256=' + sig})).status
    except urllib.error.HTTPError as e: return e.code


def msg(phone, **k): return {'id': 'wamid.' + secrets.token_hex(8), 'from': phone, **k}
def text(p, t): return msg(p, type='text', text={'body': t})
def photo(p, n): return msg(p, type='image', image={'id': n})
def voice(p, n): return msg(p, type='audio', audio={'id': n})
def tap(p, i): return msg(p, type='interactive', interactive={'button_reply': {'id': i, 'title': ''}})


def replies(phone, first=60):
    """Everything sent to one phone. The text comes first. Its voice note may arrive during the next turn, so it is only counted."""
    global voices
    out, end = [], time.time() + first
    while True:
        try: x = sent[phone].get(timeout=max(0, end - time.time()))
        except queue.Empty: return out
        if x[0] == 'voice': voices += 1; continue
        out.append(x); end = time.time() + 1.2
voices = 0


def turn(title, *messages, want=(), avoid=(), quiet=False, texts=1):
    t = time.time(); post(list(messages))
    got = replies(messages[0]['from'], 6 if quiet else 60)
    body = '\n'.join(str(x[1]) for x in got if x[0] == 'text'); buttons = [b['id'] for x in got for b in x[2]]
    print(f'\n=== {title} ({time.time() - t - (6 if not got else 1.2):.1f}s)\n{body}\n{[b["title"] for x in got for b in x[2]]}')
    check(title + ': one text', len([x for x in got if x[0] == 'text']) == (0 if quiet else texts))
    for w in want: check(f'{title}: has {w}', w.lower() in body.lower() or w in buttons)
    for a in avoid: check(f'{title}: no {a}', a.lower() not in body.lower())
    return got


def check(name, ok):
    if not ok: failures.append(name); print('  FAILED', name)


def sql(q):
    return subprocess.run(['docker', 'compose', '-f', 'compose.dev.yml', 'exec', '-T', 'db', 'psql', '-U', 'claimbuddy', '-qtAc', q], check=True, capture_output=True, text=True).stdout.strip()


def fake_calls(case):
    """Two finished desk calls, as the voice agent would report them."""
    said = {'hospital': dict(topic='sent', said='हाँ, 2:10 पर भेज दिया, reference 4471', yes_or_no='yes', clock_time='2:10 pm', reference='4471'), 'insurer': dict(topic='received', said='नहीं, हमें कुछ नहीं मिला है', yes_or_no='no')}
    tokens = {}
    for desk in said:
        tokens[desk] = secrets.token_urlsafe(24)
        call = sql(f"insert into calls (case_id, desk, phone, token) values ('{case}', '{desk}', 'simulated-{desk}', '{tokens[desk]}') returning id")
        sql(f"insert into events (case_id, actor, door, body) values ('{case}', 'ClaimBuddy', 'call', '{json.dumps({'type': 'call.placed', 'callId': call, 'desk': desk})}')")
    def api(path, b): urllib.request.urlopen(urllib.request.Request(BASE + path, json.dumps(b).encode(), {'Content-Type': 'application/json'})).read()
    for desk, a in said.items(): api('/api/agent/answer', {'call_token': tokens[desk], **a})
    for desk in said: api('/api/agent/ended', {'call_token': tokens[desk]})


def family(a):
    check('bad signature refused', post([text(a, 'hi')], sign=False) == 401)
    turn('A1 voice note before consent', voice(a, 'voice-note-hindi.ogg'), want=['Sarvam', 'consent:yes'])
    check('nothing downloaded before consent', not fetched)
    turn('A2 yes, and we ask for the card', tap(a, 'consent:yes'), want=['Ramesh Kumar', 'City Care', 'health insurance card', 'card:no'], avoid=['call:both'])
    turn('A3 health card and bill together', photo(a, 'health-card.jpg'), photo(a, 'final-bill.jpg'), want=['health card', 'bill', 'call:both'], avoid=['गड़बड़'])
    m = text(a, 'Hospital ka naam City Care Hospital hai'); turn('A4 names the hospital in Hinglish', m)
    check('same message twice', post([m]) == 200); check('no second reply', not replies(a, 4))
    turn('A5 status', text(a, 'kya hua mere claim ka?'), want=['call:both'])
    turn('A6 approves calls (calls are switched off here)', tap(a, 'call:both'), want=['hospital'])
    case = sql(f"select case_id from people where phone = '{a}'")
    day = "(now() at time zone 'Asia/Kolkata')::date"
    sql(f"insert into call_days values ('claim:{case}', {day}, 8) on conflict (key, day) do update set used = 8")
    turn('A6b the limit for today is used up', tap(a, 'call:both'), avoid=['few minutes', 'कुछ मिनट']); check('A6b no approval is written', sql(f"select count(*) from events where case_id = '{case}' and body->>'type' = 'calls.approved'") == '1')
    sql(f"delete from call_days where key = 'claim:{case}'")
    fake_calls(case); got = replies(a, 20)
    print('\n=== A7 told after the calls\n' + '\n'.join(str(x[1]) for x in got)); check('A7 told once', len([x for x in got if x[0] == 'text']) == 1); check('A7 right finding', '4471' in str(got) and '2:10' in str(got))
    turn('A8 rejection letter opens a second case', photo(a, 'rejection-letter.jpg'), avoid=['gadbad'])
    second = sql(f"select case_id from people where phone = '{a}'")
    check('A8 separate case', second != case); check('A8 two cases', sql(f"select count(*) from members where phone = '{a}'") == '2')
    print('letter case', f'{BASE}/cases/{second}')
    turn('A9 asks to delete', text(a, 'mere saare papers delete kar do'), want=['delete:yes'])
    turn('A10 deletes', tap(a, 'delete:yes'))
    check('files gone', sql(f"select count(*) from files where case_id = '{second}'") == '0'); check('readings gone', sql(f"select count(*) from events where case_id = '{second}' and (body->>'type' = 'paper.read' or body->>'fromFiles' = 'true')") == '0')
    check('other case kept', sql(f"select count(*) from files where case_id = '{case}'") == '3')
    print(f'{BASE}/cases/{case}')


def english(b):
    turn('B1 English, first contact', text(b, 'My father Suresh Rao is in Sunrise Hospital Pune since morning, the discharge is stuck because Bharat Health Insurance has not approved it'), want=['consent:yes'])
    turn('B2 yes in words', text(b, 'ok'), want=['Suresh Rao', 'Sunrise', 'card:no'])
    turn('B2b has no card', tap(b, 'card:no'), want=['call:both'], avoid=['card'])
    turn('B3 unsupported file', msg(b, type='document', document={'id': 'junk.zip'}), want=['photos and PDF'])
    turn('B4 not now', tap(b, 'call:no'), want=['not phone anyone'])
    turn('B5 thanks', text(b, 'thanks'), avoid=['phone the hospital'])


def refuses(c):
    turn('C1 says no', text(c, 'hello'), want=['consent:no']); turn('C2 no', tap(c, 'consent:no'))
    check('C no case', sql(f"select count(*) from members where phone = '{c}'") == '0'); check('C nothing kept', sql(f"select count(*) from inbox where phone = '{c}' and body is not null") == '0')


def rejected(d):
    turn('D1 letter first', photo(d, 'rejection-letter.jpg'), want=['consent:yes'])
    turn('D2 yes', tap(d, 'consent:yes'), want=['clause'])
    turn('D3 Tamil', text(d, 'என் அப்பாவின் கிளைம் ஏன் நிராகரிக்கப்பட்டது? என்ன செய்ய வேண்டும்?'))
    print('letter kept', f"{BASE}/cases/{sql(f"select case_id from people where phone = '{d}'")}")


def fights(e):
    """Letter, then policy, then the verdicts, then into the app with the same number."""
    turn('E1 letter first', photo(e, 'rejection-letter.jpg'), want=['consent:yes'])
    turn('E2 yes', tap(e, 'consent:yes'), want=['clause 4.1', 'PDF'])
    turn('E3 policy', msg(e, type='document', document={'id': 'policy-bharat.pdf'}), want=['Strong case', 'operation theatre notes', 'call:insurer'], texts=2)
    turn('E3b says yes in words (calls are switched off here)', text(e, 'haan, insurer ko phone kar do'), want=['insurer'], avoid=['hospital'])
    turn('E4 asks for the app', text(e, 'open'), want=['/cases', 'sign in'])
    opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor())
    def go(method, path, body): return json.loads(opener.open(urllib.request.Request(BASE + path, json.dumps(body).encode(), method=method)).read())
    go('PUT', '/api/session/code', {'phone': e, 'code': go('POST', '/api/session/code', {'phone': e})['test']})
    page = opener.open(BASE + '/cases').read().decode(); check('E4 only their own case', 'Sunita Kumar' in page and 'Imran Sheikh' not in page)
    page = opener.open(BASE + '/chat').read().decode(); check('E5 the app shows the same conversation', 'haan, insurer ko phone kar do' in page)


def finishes(h):
    """The letter, the public post and the money, all in the chat."""
    turn('G1 letter first', photo(h, 'rejection-letter.jpg'), want=['consent:yes']); turn('G2 yes', tap(h, 'consent:yes'), want=['clause'])
    turn('G3 too early for a post', text(h, 'post'), want=['review letter'], avoid=['#HealthInsurance'])
    turn('G4 asks for the letter', text(h, 'letter dikhaiye'), want=['Yours sincerely', 'Bharat', 'letter:sent'], texts=3)
    turn('G5 has sent it', tap(h, 'letter:sent'), want=['hound:on']); turn('G5b taps it twice', tap(h, 'letter:sent'))
    case = sql(f"select case_id from people where phone = '{h}'"); check('G5 sent once', sql(f"select count(*) from events where case_id = '{case}' and body->>'type' = 'letter.sent'") == '1')
    turn('G6 the insurer still has time', text(h, 'show the post'), avoid=['#HealthInsurance', ' am', ' pm'])
    sql(f"insert into events (case_id, at, actor, door, body) select case_id, now() - interval '9 days', actor, door, jsonb_set(body, '{{on}}', to_jsonb(((now() at time zone 'Asia/Kolkata')::date - 9)::text)) from events where case_id = '{case}' and body->>'type' = 'letter.sent'")
    turn('G7 no result in time', text(h, 'show the post'), want=['Bharat', '#HealthInsurance', '#PatientRights', 'posted:x', 'posted:linkedin'], avoid=['Sunita'], texts=4)
    turn('G8 posted it', tap(h, 'posted:x')); turn('G9 the money came', tap(h, 'outcome:paid'))
    turn('G10 nothing more to post', text(h, 'post'), avoid=['#HealthInsurance'])
    check('G what is kept', sql(f"select string_agg(body->>'type', ',' order by id) from events where case_id = '{case}' and body->>'type' in ('social.posted', 'outcome.told')") == 'social.posted,outcome.told')


def stays(g):
    """Going to hospital: the first message, the papers, and then a refusal in the same claim."""
    turn('F1 going to hospital', text(g, 'Mummy ka gall bladder ka operation hai, kal admit karna hai City Care Hospital mein'), want=['consent:yes'])
    turn('F2 yes', tap(g, 'consent:yes'), want=['card:no', '24']); case = sql(f"select case_id from people where phone = '{g}'"); check('F2 it is a stay', sql(f"select kind from cases where id = '{case}'") == 'stay')
    turn('F3 papers of the stay', photo(g, 'operation-notes-sunita.jpg'), want=['Operation notes'], avoid=['call:both'])
    turn('F4 the letter comes', photo(g, 'rejection-letter.jpg'), want=['4.1', 'PDF']); check('F4 the same claim, now rejected', sql(f"select id || kind from cases where id in (select case_id from members where phone = '{g}')") == case + 'rejected')


if __name__ == '__main__':
    threading.Thread(target=ThreadingHTTPServer(('127.0.0.1', 3299), Meta).serve_forever, daemon=True).start()
    t = time.time(); phones = [f'91700{i}' + str(secrets.randbelow(10**6)).zfill(6) for i in (1, 2, 3, 4, 1, 2, 3)]
    with concurrent.futures.ThreadPoolExecutor(7) as pool:
        for name, job in [(f.__name__, pool.submit(f, p)) for f, p in zip((family, english, refuses, rejected, fights, stays, finishes), phones) if len(sys.argv) < 2 or f.__name__ in sys.argv[1:]]:
            if job.exception(): failures.append(f'{name} stopped: {job.exception()!r}')
    print(f'\n{time.time() - t:.0f}s ' + ('ALL PASSED' if not failures else f'{len(failures)} FAILED: ' + '; '.join(failures)))
