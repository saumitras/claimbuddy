"""Small client for Sarvam Voice Agents. Reads keys from .env and never prints them."""
import json, re, urllib.request, urllib.error

ENV = dict(re.findall(r'^(\w+)=(.*)$', open('.env').read(), flags=re.M))
ENV = {k: v.strip().strip('"\'') for k, v in ENV.items()}
ORG, WS = ENV['SARVAM_ORG_ID'], ENV['SARVAM_WORKSPACE_ID']

def api(method, url, body=None):
    req = urllib.request.Request(url, json.dumps(body).encode() if body else None, method=method, headers={
        'X-API-Key': ENV['SARVAM_VOICE_API_KEY'], 'Content-Type': 'application/json', 'User-Agent': 'claimbuddy'})
    try:
        r = urllib.request.urlopen(req, timeout=30)
        return r.status, json.loads(r.read() or b'null')
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()[:600]
