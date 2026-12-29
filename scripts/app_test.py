"""Walks one rejected claim and the access rules through the running local app. Reads papers with the real models. Places no call."""
import hmac, json, re, subprocess, sys, time, urllib.request, urllib.error, uuid, http.cookiejar, hashlib, datetime
B = 'http://localhost:3220'
fails = 0
def ok(what, good, seen=''):
    global fails; fails += not good; print(('ok   ' if good else 'FAIL ') + what, '' if good else str(seen)[:400], flush=True)
class Who:
    def __init__(s): s.o = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
    def __call__(s, method, path, body=None, form=None):
        h = {}; data = None if body is None else json.dumps(body).encode()
        if form:
            b = uuid.uuid4().hex; data = b''
            for k, v in form.items():
                name, raw = (v if isinstance(v, tuple) else (None, v.encode()))
                data += f'--{b}\r\nContent-Disposition: form-data; name="{k}"{f"; filename={chr(34)}{name}{chr(34)}" if name else ""}\r\n\r\n'.encode() + raw + b'\r\n'
            data += f'--{b}--\r\n'.encode(); h['Content-Type'] = f'multipart/form-data; boundary={b}'
        try: r = s.o.open(urllib.request.Request(B + path, data, h, method=method), timeout=90); st = r.status
        except urllib.error.HTTPError as e: r, st = e, e.code
        raw = r.read()
        try: return st, json.loads(raw)
        except ValueError: return st, raw
def sql(q): return subprocess.run(['docker', 'exec', 'claimbuddy-dev-db-1', 'psql', '-U', 'claimbuddy', '-tAc', q], capture_output=True, text=True, check=True).stdout.strip()
def snap(w, cid):
    r = w.o.open(B + f'/api/cases/{cid}/live', timeout=20)
    for line in r:
        if line.startswith(b'data: '): return json.loads(line[6:])
ENV = dict(l.strip().split('=', 1) for l in open('.env') if '=' in l and not l.startswith('#'))
def person_key(p): return 'person:' + hmac.new(ENV['APP_SECRET'].encode(), f'calls:{p}'.encode(), 'sha256').hexdigest()
def used(key, n): sql(f"insert into call_days values ('{key}', (now() at time zone 'Asia/Kolkata')::date, {n}) on conflict (key, day) do update set used = {n}")
def fresh(phone): sql(f"delete from codes where phone = '{phone}'"); sql(f"delete from call_days where key in ('{sms_key(phone)}', 'sms:all')")
def sms_key(p): return 'sms:' + hmac.new(ENV['APP_SECRET'].encode(), f'calls:{p}'.encode(), 'sha256').hexdigest()
def sign_in(w, phone):
    fresh(phone); st, r = w('POST', '/api/session/code', {'phone': phone}); return st == 200 and w('PUT', '/api/session/code', {'phone': phone, 'code': r['test']})[0] == 200
def f(n): return (n, open('samples/' + n, 'rb').read())

team, person, viewer, guest, nobody = Who(), Who(), Who(), Who(), Who()
ok('no sign-in, no data', nobody('POST', '/api/cases', {})[0] == 401)
ok('wrong passcode is refused', nobody('POST', '/api/session', {'passcode': 'nope'})[0] == 401)
ok('team signs in', team('POST', '/api/session', {'passcode': 'local-only'})[0] == 200)
st, c = team('POST', '/api/cases', {'kind': 'rejected', 'patientName': 'Test Sunita', 'hospitalName': '', 'insurerName': 'Bharat Health Insurance'}); cid = c['id']; P = f'/api/cases/{cid}'
try:
    t = time.time()
    st, r = team('POST', P + '/papers', form={'file': f('rejection-letter.jpg')}); ok(f'letter is read ({time.time()-t:.0f} s)', r == {'kind': 'rejection_letter'}, r)
    t = time.time(); st, r = team('POST', P + '/papers', form={'file': f('policy-bharat.pdf')}); ok(f'policy is read ({time.time()-t:.0f} s)', r == {'kind': 'policy'}, r)
    st, r = team('POST', P + '/papers', form={'file': ('a.jpg', b'not a photo')}); ok('a fake photo is refused', st == 415, r)
    s = snap(team, cid); kinds = [e['body']['type'] for e in s['events']]
    ok('reasons were read again once the policy came', kinds.count('letter.read') == 2 and kinds.count('policy.read') == 1, kinds)
    read = [e['body'] for e in s['events'] if e['body']['type'] == 'letter.read'][-1]['reasons']
    ok('reasons understood', [x['kind'] for x in read] == ['not_declared', 'papers_missing'] and read[1]['papers'] == ['operation theatre notes'], read)
    ok('clause 4.1 found word for word', read[0]['clause'] and read[0]['clause']['number'] == '4.1', read)
    st, r = team('POST', P + '/papers', form={'file': f('final-bill.jpg'), 'answers': 'operation theatre notes'}); ok('the missing paper can be added', st == 200, r)
    st, r = team('POST', P + '/do', {'do': 'letter', 'kind': 'review'}); lid = r.get('letterId'); ok('letter is written', st == 200, r)
    text = [e['body'] for e in snap(team, cid)['events'] if e['body']['type'] == 'letter.made'][-1]['text']
    ok('letter holds the dates, the clause and the paper', all(x in text for x in ('1 Apr 2021', '18 Nov 2026', 'Clause 5.2', 'operation theatre notes')), text)
    ok('letter can be changed', team('POST', P + '/do', {'do': 'letter.edit', 'letterId': lid, 'text': text + '\nThank you.'})[0] == 200)
    ok('a future date is refused', team('POST', P + '/do', {'do': 'letter.sent', 'letterId': lid, 'on': '2099-01-01'})[0] == 400)
    ok('letter is marked as sent', team('POST', P + '/do', {'do': 'letter.sent', 'letterId': lid, 'on': datetime.date.today().isoformat()})[0] == 200)
    ok('a bad date is refused', team('POST', P + '/do', {'do': 'fact', 'key': 'covered_since', 'value': 'long ago'})[0] == 400)
    ok('the hospital is not called about a rejection', 'errors' in (r := team('POST', P + '/calls', {'calls': [{'desk': 'hospital', 'phone': 0}]})[1]) and r['errors'], r)
    # family members, with invented numbers that are never messaged
    A, V = '917000000001', '917000000002'
    ok('add someone who can approve', team('POST', P + '/do', {'do': 'person.add', 'name': 'Test A', 'phone': A[2:], 'role': 'approve'})[0] == 200)
    ok('add someone who can only view', team('POST', P + '/do', {'do': 'person.add', 'name': 'Test V', 'phone': V[2:], 'role': 'view'})[0] == 200)
    ok('a wrong number is refused', team('POST', P + '/do', {'do': 'person.add', 'name': 'X', 'phone': '12345', 'role': 'view'})[0] == 400)
    code = lambda w, phone: w('POST', '/api/session/code', {'phone': phone})
    enter = lambda w, phone, c: w('PUT', '/api/session/code', {'phone': phone, 'code': c})[0]
    for bad in ('12345', '+1 500 555 0001', '917000', '5000000001'): ok(f'no code for {bad}', code(nobody, bad)[0] == 400)
    fresh(A); st, r = code(person, '+91 70000 00001'); ok('a code is sent', st == 200 and len(r['test']) == 6, r)
    ok('only a sealed copy is kept', r['test'] not in sql(f"select hash from codes where phone = '{A}'"))
    ok('no second code straight away', code(nobody, A)[0] == 429); wrong = f"{(int(r['test']) + 1 - 100000) % 900000 + 100000}"
    ok('a wrong code is refused', enter(nobody, A, wrong) == 401); ok("someone else's code is refused", enter(nobody, V, r['test']) == 401)
    ok('the right code signs in', enter(person, A, r['test']) == 200); ok('it works once', enter(nobody, A, r['test']) == 401)
    fresh(V); r = code(viewer, V)[1]; [enter(nobody, V, '000000') for _ in range(5)]; ok('five wrong tries use a code up', enter(nobody, V, r['test']) == 401)
    fresh(V); r = code(viewer, V)[1]; sql(f"update codes set expires_at = now() - interval '1 second' where phone = '{V}'"); ok('an old code is refused', enter(nobody, V, r['test']) == 401)
    fresh(V); used(sms_key(V), 6); st, r = code(viewer, V); ok('a number gets only so many codes a day', st == 429 and 'today' in r['error'], r)
    fresh(V); used('sms:all', 300); st, r = code(viewer, V); ok('so does everyone together', st == 429 and 'Too many people' in r['error'], r); ok('that is not held against the number', sql(f"select coalesce(sum(used), 0) from call_days where key = '{sms_key(V)}'") == '0')
    ok('the viewer signs in', sign_in(viewer, V))
    page = re.sub(rb'<script.*?</script>', b'', person('GET', '/')[1], flags=re.S); ok('someone new is told a claim is shared, and asked first', b'Someone has shared a claim with you' in page and b'Test Sunita' not in page)
    ok('nothing is read before they agree', person('POST', P + '/papers', form={'file': f('final-bill.jpg')})[0] == 403)
    ok('a guest has no name to give', guest('POST', '/api/me', {'name': 'Someone'})[0] == 401); ok('they agree', person('POST', '/api/me', {'name': 'Test A'})[0] == 200)
    paper_key = person_key(A).replace('person:', 'paper:'); used(paper_key, 100); st, r = person('POST', P + '/papers', form={'file': f('final-bill.jpg')}); ok('papers have a daily limit for each person', st == 429 and '100 papers' in r['error'], r); used(paper_key, 0)
    ok('approver sees the case', snap(person, cid)['access'] == 'approve'); ok('viewer sees the case', snap(viewer, cid)['access'] == 'view')
    ok('viewer gets no phone list', snap(viewer, cid)['phones'] == [])
    ok('no full phone number leaves the server', A not in json.dumps(snap(team, cid)))
    ok('viewer cannot call', viewer('POST', P + '/calls', {'calls': [{'desk': 'insurer', 'phone': 0}]})[0] == 403)
    ok('viewer cannot delete', viewer('DELETE', P + '/papers')[0] == 403); ok('viewer cannot add people', viewer('POST', P + '/do', {'do': 'person.add', 'name': 'X', 'phone': '7000000003', 'role': 'approve'})[0] == 403)
    fid = next(iter(s['files'])); guest('POST', '/api/session/sample')
    for what, path in (('case', P + '/live'), ('paper', f'/api/files/{fid}')): ok(f'guest cannot see a real {what}', guest('GET', path)[0] == 404)
    ok('guest cannot start a case', guest('POST', '/api/cases', {'kind': 'rejected', 'patientName': 'Xx', 'hospitalName': '', 'insurerName': 'Yy'})[0] == 403)
    page = guest('GET', '/cases')[1]; ok('guest list has only samples', b'Test Sunita' not in page and b'Imran Sheikh' in page)
    ok('approver cannot open samples or other cases', person('GET', '/api/cases/5a3b1e00-0000-4000-8000-000000000001/live')[0] == 404)
    pid = [p for p in snap(team, cid)['people'] if p['name'] == 'Test V'][0]['id']; team('POST', P + '/do', {'do': 'person.remove', 'id': pid})
    ok('someone removed loses the case', viewer('GET', P + '/live')[0] == 404)
    # daily call limits. Calls are switched off here, so a call that is let through fails to be placed
    ring = lambda w: w('POST', P + '/calls', {'calls': [{'desk': 'insurer', 'phone': 0}]})
    ok('a call that is not placed is not counted', ring(person)[0] == 409 and snap(person, cid)['callsLeft'] == {'left': 8, 'of': 8, 'per': 'claim'}, snap(person, cid)['callsLeft'])
    asked = lambda: sql(f"select count(*) from events where case_id = '{cid}' and body->>'type' <> 'message.sent'"); n = asked()
    used('claim:' + cid, 8); st, r = ring(person); ok('a claim stops at its daily limit', st == 429 and 'This claim' in r['error'], r); ok('the team too', ring(team)[0] == 429)
    used('claim:' + cid, 0); used(person_key(A), 12); st, r = ring(person); ok('a person stops at theirs', st == 429 and 'You have used' in r['error'], r)
    ok('no approval and no call is written when the limit stops it', asked() == n)
    ok('the team is not held by it', ring(team)[0] == 409); used(person_key(A), 0)
    # the account
    ok('a guest has no account page', b'Delete your account' not in guest('GET', '/account')[1])
    old = Who(); ok('a second device signs in', sign_in(old, A) and snap(old, cid)['access'] == 'approve')
    ok('sign out the others', person('POST', '/api/me/devices')[0] == 200); ok('the other device is out', old('GET', P + '/live')[0] == 404 and b'Sign in' in old('GET', '/')[1]); ok('this one stays in', snap(person, cid)['access'] == 'approve')
    ok('a new name shows on the claim', person('POST', '/api/me', {'name': 'Test Asha'})[0] == 200 and 'Test Asha' in [p['name'] for p in snap(team, cid)['people']], snap(team, cid)['people'])
    B2 = '917000000003'; team('POST', P + '/do', {'do': 'person.add', 'name': 'Test B', 'phone': B2[2:], 'role': 'approve'}); other = Who(); sign_in(other, B2)
    own = other('POST', '/api/me', {'name': 'Test B'}) and other('POST', '/api/cases', {'kind': 'rejected', 'patientName': 'Test Only Mine', 'hospitalName': '', 'insurerName': 'Bharat Health Insurance'})[1]['id']
    page = re.sub(rb'<script.*?</script>', b'', other('GET', '/account')[1], flags=re.S); ok('the page lists what goes and what stays', page.index(b'Test Only Mine') < page.index(b'Stays with your family') < page.index(b'Test Sunita'))
    ok('not deleted if the list is out of date', other('DELETE', '/api/me', {'claims': [cid]})[0] == 409 and other('DELETE', '/api/me', {})[0] == 409 and sql(f"select count(*) from cases where id = '{own}'") == '1')
    sql(f"insert into calls (case_id, desk, phone, token) values ('{own}', 'insurer', 'simulated', '{uuid.uuid4().hex}')"); ok('not deleted during a call', other('DELETE', '/api/me', {'claims': [own]})[0] == 409 and sql(f"select count(*) from cases where id = '{own}'") == '1'); sql(f"update calls set status = 'ended', ended_at = now(), interaction_id = 'x' where case_id = '{own}'")
    twin = Who(); sign_in(twin, B2)
    ok('the account is deleted', other('DELETE', '/api/me', {'claims': [own]})[0] == 200 and sql(f"select (select count(*) from cases where id = '{own}') + (select count(*) from people where phone = '{B2}') + (select count(*) from members where phone = '{B2}')") == '0')
    ok('its other devices are out', twin('GET', P + '/live')[0] == 404); ok('the shared claim is still there', snap(person, cid)['access'] == 'approve' and 'Test B' not in [p['name'] for p in snap(team, cid)['people']])
    # practice
    G = '/api/cases/5a3b1e00-0000-4000-8000-000000000002/practice'
    st, r = guest('POST', G, form={'q': 'q0', 'text': 'Hamari policy April 2021 se chal rahi hai. Paanch saal ho gaye, ab aap yeh keh kar claim nahi rok sakte.'})
    ok('practice: two of three points heard', st == 200 and [p['made'] for p in r['points']] == [True, True, False], r)
    st, r = guest('POST', G, form={'q': 'q0', 'text': 'Mujhe nahi pata, aap please paise de dijiye.'}); ok('practice: an empty answer earns nothing', st == 200 and not any(p['made'] for p in r['points']), r)
    st, r = guest('GET', G + '?q=q1&lang=hi'); ok('practice: the question is spoken', st == 200 and r[:4] == b'OggS', (st, r[:50]))
    wav = subprocess.run(['ffmpeg', '-v', 'error', '-i', 'pipe:0', '-ar', '16000', '-ac', '1', '-f', 'wav', 'pipe:1'], input=r, capture_output=True).stdout
    st, r = guest('POST', G, form={'q': 'q1', 'audio': ('a.wav', wav)}); ok('practice: a spoken answer is heard', st == 200 and len(r['said']) > 10, r)
    # deleting
    st, r = team('DELETE', P + '/papers'); s = snap(team, cid); left = json.dumps(s['events'])
    ok('deleting removes the files, the readings and the letters', r.get('deleted') == 3 and not s['files'] and not any(x in left for x in ('paper.read', 'letter.made', 'policy.read', 'letter.read')), (r, [e['body']['type'] for e in s['events']]))
finally:
    sql(f"delete from cases where id = '{cid}'"); [fresh(p) for p in ('917000000001', '917000000002', '917000000003')]; sql("delete from people where phone in ('917000000001', '917000000002', '917000000003')"); sql("delete from cases where patient_name = 'Test Only Mine'"); sql(f"delete from call_days where key in ('claim:{cid}', '{person_key('917000000001')}')")
print('\nAll passed' if not fails else f'\n{fails} failed'); sys.exit(bool(fails))
