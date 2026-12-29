"""Many new people at once, each with their own number: sign in, start a claim, share it, chat, get both calls, delete the account.
Runs against a production build with an empty database of its own, and stands in for the calling service: no phone rings and no SMS is sent.
Start that build with TEST_PHONE_NUMBERS=+916000000001,+916000000002. Those two are in the crowd, and must get calls like everyone else.

python3 scripts/many_users_test.py http://127.0.0.1:3221 many_users [people]
"""
import hashlib, hmac, json, random, subprocess, sys, threading, time, urllib.error, urllib.parse, urllib.request, uuid
from concurrent.futures import ThreadPoolExecutor
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
B, DB, N = sys.argv[1], sys.argv[2], int(sys.argv[3]) if len(sys.argv) > 3 else 60
ENV = dict(l.strip().split('=', 1) for l in open('.env') if '=' in l and not l.startswith('#')); fails = 0
def ok(what, good, seen=''):
    global fails; fails += not good; print(('ok   ' if good else 'FAIL ') + what, '' if good else str(seen)[:500], flush=True)
def sql(q): return subprocess.run(['docker', 'exec', '-i', 'claimbuddy-dev-db-1', 'psql', '-U', 'claimbuddy', '-qtA', '-v', 'ON_ERROR_STOP=1', DB], input=q, capture_output=True, text=True, check=True).stdout.strip()
times = []
class Who:
    cookie = ''
    def __call__(s, method, path, body=None, form=None):
        h = {'Cookie': s.cookie}; data = None if body is None else json.dumps(body).encode()
        if form:
            b = uuid.uuid4().hex; data = ''.join(f'--{b}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n' for k, v in form).encode() + f'--{b}--\r\n'.encode(); h['Content-Type'] = f'multipart/form-data; boundary={b}'
        t = time.time()
        try: r = urllib.request.urlopen(urllib.request.Request(B + path, data, h, method=method), timeout=60); st = r.status
        except urllib.error.HTTPError as e: r, st = e, e.code
        c = r.headers.get('Set-Cookie'); raw = r.read(); times.append((time.time() - t, method + ' ' + path.split('/')[-1]))
        if c: s.cookie = c.split(';')[0]
        try: return st, json.loads(raw)
        except ValueError: return st, raw.decode('utf8', 'replace')
    def live(s, path):
        with urllib.request.urlopen(urllib.request.Request(B + path, headers={'Cookie': s.cookie}), timeout=30) as r:
            for l in r:
                if l.startswith(b'data: '): return json.loads(l[6:])
rung, lock = [], threading.Lock()
class Phones(BaseHTTPRequestHandler):
    """Rings nobody. Every call is over at once, and is in the records from then on, newest first and at most 100 at a time."""
    def log_message(self, *a): pass
    def out(self, body): body = json.dumps(body).encode(); self.send_response(200); self.send_header('Content-Type', 'application/json'); self.send_header('Content-Length', str(len(body))); self.end_headers(); self.wfile.write(body)
    def do_GET(self):
        q = {k: v[0] for k, v in urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query).items()}; at = int(q.get('offset', 0))
        self.out({'items': [{'attempt_id': r['id'], 'connectivity_status': 'connected', 'ended_by': 'USER', 'duration_in_seconds': 42} for r in rung[::-1] if r['over']][at:at + min(100, int(q.get('limit', 10)))]})
    def do_POST(self):
        b = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        with lock: r = {'id': uuid.uuid4().hex, 'to': b['user_config']['user_phone_number'], 'over': False, **b['app_config']['agent_variables']}; rung.append(r)
        self.out({'attempt_id': r['id']})
threading.Thread(target=ThreadingHTTPServer(('127.0.0.1', 3298), Phones).serve_forever, daemon=True).start()

people = [f'91{random.choice("6789")}{random.randrange(10**9):09d}' for _ in range(N)]; people[:2] = ['916000000001', '916000000002']
seal = lambda p: hmac.new(ENV['APP_SECRET'].encode(), f'code:{p}:246810'.encode(), hashlib.sha256).hexdigest()
Who()('GET', '/enter'); Who()('PUT', '/api/session/code', {'phone': people[0], 'code': '000000'})  # makes the tables
sql(';'.join(f"insert into codes (phone, hash, expires_at) values ('{p}', '{seal(p)}', now() + interval '1 hour')" for p in people))
who, claim, bad = {}, {}, []
def need(p, what, good, seen=''):
    if not good: bad.append((p[-4:], what, str(seen)[:200]))
def arrive(k):
    p, me = people[k], Who(); who[p] = me
    st = me('PUT', '/api/session/code', {'phone': p[2:] if k % 2 else '+91 ' + p[2:7] + ' ' + p[7:], 'code': '246810'}); need(p, 'signs in', st[0] == 200, st)
    need(p, 'is asked to agree first', 'I agree, start' in me('GET', '/')[1]); need(p, 'cannot start before that', me('POST', '/api/cases', {'kind': 'discharge', 'patientName': 'Xx', 'hospitalName': 'Yy', 'insurerName': 'Zz'})[0] == 403)
    need(p, 'agrees', me('POST', '/api/me', {'name': f'Person {k}'})[0] == 200); need(p, 'starts empty', 'Start with one claim' in me('GET', '/')[1])
    st = me('POST', '/api/cases', {'kind': 'discharge', 'patientName': f'Patient {k}', 'hospitalName': 'City Care Hospital', 'insurerName': 'Suraksha Health'}); need(p, 'starts a claim', st[0] == 200, st); claim[p] = st[1]['id']
    st = me('POST', f'/api/cases/{claim[p]}/do', {'do': 'person.add', 'name': 'Family', 'phone': people[(k + 1) % N], 'role': 'view'}); need(p, 'shares it', st[0] == 200, st)
    for page in ('/', '/cases', f'/cases/{claim[p]}', '/chat', '/followups', '/calls', '/papers', '/letters', '/socials', '/practice', '/score', '/desks', '/compliance', '/account', '/new', '/add', '/safety'):
        st = me('GET', page); need(p, 'opens ' + page, st[0] == 200 and 'Something went wrong' not in st[1], st[0])
def approve(k):
    p, me = people[k], who[people[k]]; s = me.live(f'/api/cases/{claim[p]}/live')
    need(p, 'only their own phone can ring', [x['own'] for x in s['phones']] == [True] and p[-4:] in s['phones'][0]['name'], s['phones'])
    st = me('POST', f'/api/cases/{claim[p]}/calls', {'calls': [{'desk': 'hospital', 'phone': 0}, {'desk': 'insurer', 'phone': 0}]}); need(p, 'gets both calls', st[0] == 200 and not st[1].get('errors'), st)
def private(k):
    p, me = people[k], who[people[k]]; before, far = people[(k - 1) % N], people[(k + 7) % N]
    need(p, 'sees the claim shared with them', me.live(f'/api/cases/{claim[before]}/live')['access'] == 'view'); need(p, 'cannot call on it', me('POST', f'/api/cases/{claim[before]}/calls', {'calls': [{'desk': 'insurer', 'phone': 0}]})[0] == 403)
    need(p, "cannot open a stranger's claim", me('GET', f'/api/cases/{claim[far]}/live')[0] == 404 and me('POST', f'/api/cases/{claim[far]}/do', {'do': 'fact', 'key': 'accident', 'value': 'yes'})[0] == 404)
    page = me('GET', '/cases')[1]; need(p, 'lists only their two', f'Patient {k}<' in page and f'Patient {(k + 7) % N}<' not in page)
def pair(k):
    # Two people who can both act on one claim leave together. It must go with them.
    if k % 2: return
    a, b = people[k], people[k + 1]; me, you = who[a], who[b]
    st = me('POST', '/api/cases', {'kind': 'rejected', 'patientName': f'Shared {k}', 'hospitalName': '', 'insurerName': 'Suraksha Health'}); me('POST', f"/api/cases/{st[1]['id']}/do", {'do': 'person.add', 'name': 'B', 'phone': b, 'role': 'approve'})
def leave(k):
    p, me = people[k], who[people[k]]
    for _ in range(3):  # the list changes when the other one has just left
        shown = sql(f"select c.id from cases c join members m on m.case_id = c.id where m.phone = '{p}' and m.role = 'approve' and not exists (select 1 from members o where o.case_id = c.id and o.phone <> m.phone and o.role = 'approve')").split()
        st = me('DELETE', '/api/me', {'claims': shown})
        if st[0] != 409: break
    need(p, 'deletes the account', st[0] == 200, st)
def all_at_once(what, step):
    n, t = len(bad), time.time()
    def safe(k):
        try: step(k)
        except Exception as e: bad.append((people[k][-4:], what, repr(e)))
    with ThreadPoolExecutor(N) as x: list(x.map(safe, range(N)))
    ok(f'{N} at once: {what} ({time.time() - t:.1f}s)', len(bad) == n, bad[n:n + 4])
def until(what, test, seconds):
    end = time.time() + seconds
    while time.time() < end and not test(): time.sleep(.5)
    ok(what, test())
all_at_once('sign in, start and share a claim, open every page', arrive); all_at_once('see only what is theirs', private); all_at_once('approve calls to both desks', approve)
ok('each phone rang once', sorted(r['to'] for r in rung) == sorted('+' + p for p in people), len(rung))
for r in rung: r['over'] = True
until('the second desk rang on every phone too', lambda: len(rung) == 2 * N, 75)
for r in rung: r['over'] = True
until(f'all {2 * N} calls were settled', lambda: sql("select count(*) from calls where status = 'ended'") == str(2 * N), 45)
ok('nobody was rung on another number', all(sorted(r['to'] for r in rung).count('+' + p) == 2 for p in people))
until('everyone is told the result in their chat', lambda: sql("select count(distinct m.case_id) from members m join chats c on c.phone = m.phone and c.case_id = m.case_id where m.role = 'approve' and not c.mine") == str(N), 30)
all_at_once('share a claim both can act on', pair); all_at_once('delete their accounts', leave); ok('nothing is left', sql('select (select count(*) from people) + (select count(*) from cases where not sample) + (select count(*) from calls)') == '0')
times.sort(); print(f'{len(times)} requests: half within {times[len(times) // 2][0] * 1000:.0f} ms, 95 in 100 within {times[int(len(times) * .95)][0] * 1000:.0f} ms, slowest {times[-1][0]:.1f} s ({times[-1][1]})')
print('all good' if not fails else f'{fails} failed'); sys.exit(fails > 0)
