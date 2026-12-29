"""Compare ways to read a paper sent on WhatsApp. Uses only the invented papers in samples/."""
import base64, json, sys, time, urllib.error, urllib.request, uuid
from concurrent.futures import ThreadPoolExecutor
ENV = dict(l.strip().split('=', 1) for l in open('.env') if '=' in l and not l.startswith('#'))
KEY = {'api-subscription-key': ENV['SARVAM_API_KEY']}
S = {'type': ['string', 'null']}
SCHEMA = {'type': 'object', 'additionalProperties': False, 'properties': {
    'kind': {'type': 'string', 'enum': ['health_card', 'final_bill', 'discharge_summary', 'rejection_letter', 'policy', 'prescription', 'id_proof', 'other', 'unreadable']},
    'patient_name': S, 'insurer_name': S, 'tpa_name': S, 'policy_number': S, 'member_id': S, 'claim_number': S, 'hospital_name': S,
    'valid_from': S, 'valid_to': S, 'admitted_on': S, 'discharged_on': S, 'letter_date': S, 'diagnosis': S, 'amount_claimed': S, 'amount_total': S,
    'reasons': {'type': 'array', 'items': {'type': 'object', 'additionalProperties': False, 'properties': {'words': {'type': 'string'}, 'clause': S}, 'required': ['words', 'clause']}}}}
SCHEMA['required'] = list(SCHEMA['properties'])
ASK = 'Read this paper from an Indian health insurance claim. Copy every value exactly as printed. Use null for anything not printed or not readable. Never guess. "reasons" is only for the reasons a rejection letter gives. Never copy an Aadhaar number.'

def http(method, url, data=None, headers={}):
    try: return json.load(urllib.request.urlopen(urllib.request.Request(url, data, {**KEY, **headers}, method=method), timeout=90))
    except urllib.error.HTTPError as e: return {'http': e.code, 'body': e.read().decode()[:300]}

def chat(model, name):
    img = base64.b64encode(open(f'samples/{name}.jpg', 'rb').read()).decode()
    body = {'model': model, 'max_tokens': 3000, 'temperature': 0, 'reasoning_effort': 'none' if len(sys.argv) < 2 else sys.argv[1],
            'messages': [{'role': 'user', 'content': [{'type': 'text', 'text': ASK}, {'type': 'image_url', 'image_url': {'url': 'data:image/jpeg;base64,' + img}}]}],
            'response_format': {'type': 'json_schema', 'json_schema': {'name': 'paper', 'schema': SCHEMA, 'strict': True}}}
    t = time.time(); r = http('POST', 'https://api.sarvam.ai/v2/chat/completions', json.dumps(body).encode(), {'Content-Type': 'application/json', 'Authorization': 'Bearer ' + ENV['SARVAM_API_KEY']})
    return time.time() - t, r['choices'][0]['message']['content'] if 'choices' in r else r

def extract(_, name):
    b = uuid.uuid4().hex; parts = b''
    for k, v in (('schema', json.dumps(SCHEMA)), ('language', 'en-IN'), ('output_format', 'json')):
        parts += f'--{b}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode()
    parts += f'--{b}\r\nContent-Disposition: form-data; name="file"; filename="{name}.jpg"\r\nContent-Type: image/jpeg\r\n\r\n'.encode() + open(f'samples/{name}.jpg', 'rb').read() + f'\r\n--{b}--\r\n'.encode()
    t = time.time(); J = 'https://api.sarvam.ai/doc-ai/v1/job'
    r = http('POST', f'{J}/extract', parts, {'Content-Type': f'multipart/form-data; boundary={b}'})
    if 'job_id' not in r: return time.time() - t, r
    while time.time() - t < 60:
        s = http('GET', f'{J}/{r["job_id"]}/status')
        if s.get('status') in ('completed', 'partially_completed', 'failed', 'rejected'): break
        time.sleep(1)
    return time.time() - t, http('GET', f'{J}/{r["job_id"]}/results') if s.get('status') != 'failed' else s

JOBS = [(f, m, n) for n in ('health-card', 'final-bill', 'rejection-letter') for f, m in ((extract, 'document-ai'), (chat, 'glm5.3-flash'), (chat, 'gemma4'), (chat, 'qwen38-27b'))]
for (f, m, n), (sec, out) in zip(JOBS, ThreadPoolExecutor(6).map(lambda j: j[0](j[1], j[2]), JOBS)):
    if isinstance(out, str):
        try: out = {k: v for k, v in json.loads(out).items() if v}
        except ValueError: pass
    print(f'\n## {n} | {m} | {sec:.1f}s\n{json.dumps(out, ensure_ascii=False)[:1500]}')
