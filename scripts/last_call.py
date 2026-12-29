"""Show the newest call's record and transcript. Hides the phone number and email."""
import json, sys, urllib.parse
from datetime import datetime, timedelta, timezone
sys.path.insert(0, 'scripts')
from sarvam_voice import api, ENV, ORG, WS
A = f'https://apps.sarvam.ai/api/analytics/v1/{ORG}/{WS}/{ENV["SARVAM_DESK_APP_ID"]}'
now = datetime.now(timezone.utc); f = '%Y-%m-%dT%H:%M:%SZ'
q = urllib.parse.urlencode({'start_datetime': (now - timedelta(hours=1)).strftime(f), 'end_datetime': (now + timedelta(hours=1)).strftime(f), 'limit': 50})
s, o = api('GET', f'{A}/attempts?{q}')
if s != 200: sys.exit(f'{s} {o}')
for x in o['items']:
    print({k: x.get(k) for k in ('attempt_id', 'start_datetime', 'channel_direction', 'channel_provider', 'connectivity_status', 'failure_reason', 'duration_in_seconds', 'interaction_id', 'is_debug_call')})
calls = [x for x in o['items'] if not x.get('is_debug_call') and x.get('interaction_id') and x.get('duration_in_seconds')]
if not calls: sys.exit('No finished phone call yet.')
x = max(calls, key=lambda x: x.get('start_datetime') or '')
print(json.dumps({k: v for k, v in x.items() if not k.startswith('user_') and k != 'audio_url'}, ensure_ascii=False))
for i in (x['interaction_id'], urllib.parse.quote(x['interaction_id'], safe='')):
    s, t = api('GET', f'{A}/transcripts/{i}')
    if s == 200: print(json.dumps(t, ensure_ascii=False, indent=0)[:9000]); break
else: print('transcript', s, t)
