"""Can Prism tell who has to send a missing paper? The first case is from a real test call, the rest are invented."""
import json, statistics, time, urllib.request
from concurrent.futures import ThreadPoolExecutor

ENV = dict(l.strip().split('=', 1) for l in open('.env') if '=' in l and not l.startswith('#'))
H, I = 'the hospital insurance desk', 'the insurance company claims desk'
CASES = [
    (H, 'नहीं, आपको भेजना होगा। हमारे पास रिकॉर्ड नहीं है आपका।', 'family'), (H, 'patient ke ghar walo ko purana policy paper lana hai', 'family'),
    (H, 'You need to bring the Aadhaar card', 'family'), (H, 'family से consent form पर sign चाहिए', 'family'), (H, 'आप लोग पुराना claim letter दे दीजिए', 'family'),
    (H, 'डॉक्टर ने अभी discharge summary sign नहीं की', 'hospital'), (H, 'pharmacy का बिल बन रहा है', 'hospital'), (H, 'our billing team is still preparing it', 'hospital'),
    (H, 'insurance company ने अभी query का जवाब नहीं दिया', 'insurer'), (H, 'TPA se approval letter aana baaki hai', 'insurer'),
    (H, 'अभी उनका पास्ट में जो क्लेम हुआ था, उसका रिकॉर्ड नहीं है मेरे पास।', 'not_said'), (H, 'एक report बाकी है', 'not_said'), (H, 'बाद में फोन कीजिए', 'not_said'),
    (I, 'हॉस्पिटल ने implant का invoice नहीं भेजा', 'hospital'), (I, 'the hospital has to upload the final bill', 'hospital'), (I, 'patient को KYC जमा करना है', 'family'),
    (I, 'हमारे डॉक्टर अभी file देख रहे हैं', 'insurer'), (I, 'आपको bank details भेजनी होंगी', 'family'), (I, 'discharge summary नहीं मिली', 'not_said'), (I, 'one document is missing', 'not_said'),
]
CRITERIA = {'family': "The patient, the family or the caller has to give or send it. The caller speaks for the family, so 'you have to send it' means the family.",
            'hospital': 'The hospital, its doctors or its billing team has to prepare or send it.', 'insurer': 'The insurance company or TPA has to do it.',
            'not_said': 'The reply does not say who has to send or do it.'}


def ask(c):
    who, said, want = c
    body = {'model': 'sarvam-prism', 'state': f"A caller for the patient's family is talking to {who}.\nQuestion: What is still missing, and who has to send it?\nReply: {said}",
            'questions': {'q': {'type': 'choice', 'instructions': 'Going only by the reply, who has to send or do what is missing?', 'criteria': CRITERIA}}}
    r = urllib.request.Request('https://api.sarvam.ai/v2/systemone', json.dumps(body).encode(), {'api-subscription-key': ENV['SARVAM_API_KEY'], 'Content-Type': 'application/json'})
    t = time.time(); a = json.load(urllib.request.urlopen(r, timeout=20))['answers']['q']
    return said, want, a['choice'], a['confidence'], time.time() - t


out = list(ThreadPoolExecutor(6).map(ask, CASES))
for said, want, got, conf, _ in out: print(f'{"ok  " if want == got else "MISS"} {conf:.2f}  {got:9}' + ('' if want == got else f' (wanted {want})') + f'  "{said}"')
print(f'{sum(o[1] == o[2] for o in out)}/{len(out)} right, median {statistics.median(o[4] for o in out):.2f}s')
