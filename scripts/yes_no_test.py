"""Can Prism tell yes, no and "did not say" apart in desk replies? All examples are invented. Prints every miss."""
import json, statistics, time, urllib.request
from concurrent.futures import ThreadPoolExecutor

ENV = dict(l.strip().split('=', 1) for l in open('.env') if '=' in l and not l.startswith('#'))
SENT = 'Have the final bill and discharge summary been sent to the insurer?'
GOT = 'Have you received the final discharge request from the hospital?'
GOT2 = 'The hospital says it sent the final discharge request at 2:10 pm. Has it reached you?'
OK = 'Has the final approval been given?'
NEED = 'Is anything still needed from the hospital or the family?'
AGAIN = 'Have you sent it to the insurer again now?'
CASES = [
    (SENT, 'हाँ, भेज दिया है', 'yes'), (SENT, 'कर दिया मैडम, सुबह ही', 'yes'), (SENT, 'It went out at 2:10', 'yes'), (SENT, 'भेजा है ना, नंबर 4471', 'yes'),
    (SENT, 'नहीं, अभी बिल बन रहा है', 'no'), (SENT, 'Doctor ne abhi sign nahi kiya', 'no'), (SENT, 'not yet, pharmacy clearance is pending', 'no'),
    (SENT, 'देखना पड़ेगा', 'not_said'), (SENT, 'आप कौन बोल रहे हैं?', 'not_said'), (SENT, 'एक मिनट होल्ड कीजिए', 'not_said'), (SENT, 'hello? आवाज़ नहीं आ रही', 'not_said'),
    (GOT, 'अभी busy हूँ, बाद में फोन कीजिए', 'not_said'), (GOT, 'नहीं, अभी बात नहीं कर सकता', 'not_said'), (GOT, 'यह जानकारी हम फोन पर नहीं दे सकते', 'not_said'),
    (GOT, 'patient का नाम क्या है?', 'not_said'), (GOT, 'सिस्टम डाउन है, अभी नहीं देख सकते', 'not_said'), (GOT, 'Please call the toll free number', 'not_said'),
    (GOT2, 'नहीं, हमारे पास कुछ नहीं आया', 'no'), (GOT2, 'system mein show nahi ho raha', 'no'), (GOT2, 'We have nothing from them so far', 'no'),
    (GOT2, 'हाँ मिल गया था, दो बजकर चालीस मिनट पर', 'yes'), (GOT2, 'yes it is in the queue', 'yes'), (GOT2, 'आया है, process में है', 'yes'),
    (OK, 'अभी pending है', 'no'), (OK, 'approve हो गया, letter भेज दिया', 'yes'), (OK, 'medical team देख रही है', 'no'), (OK, 'मुझे नहीं पता, दूसरे department से पूछिए', 'not_said'),
    (NEED, 'हॉस्पिटल ने implant का invoice नहीं भेजा', 'yes'), (NEED, 'नहीं, सब कुछ मिल गया है', 'no'), (NEED, 'no, all documents are complete', 'no'), (NEED, 'discharge summary पर stamp चाहिए', 'yes'),
    (AGAIN, 'ठीक है, अभी दोबारा भेज दिया', 'yes'), (AGAIN, 'हम एक बार ही भेजते हैं', 'no'), (AGAIN, 'देखते हैं', 'not_said'),
]
CRITERIA = {'yes': 'The reply says the answer to the question is yes.', 'no': 'The reply says the answer to the question is no, or not yet.',
            'not_said': 'The reply does not answer the question. The person is busy, asks to call later, asks something back, asks to hold, cannot check, or refuses.'}


def ask(c):
    q, said, want = c
    body = {'model': 'sarvam-prism', 'state': f'Question: {q}\nReply: {said}', 'questions': {'q': {'type': 'choice', 'instructions': 'What is the answer to the question, going only by the reply?', 'criteria': CRITERIA}}}
    r = urllib.request.Request('https://api.sarvam.ai/v2/systemone', json.dumps(body).encode(), {'api-subscription-key': ENV['SARVAM_API_KEY'], 'Content-Type': 'application/json'})
    t = time.time(); a = json.load(urllib.request.urlopen(r, timeout=20))['answers']['q']
    return q, said, want, a['choice'], a['confidence'], time.time() - t


out = list(ThreadPoolExecutor(6).map(ask, CASES))
for q, said, want, got, conf, _ in out:
    if want != got: print(f'MISS {conf:.2f}  wanted {want}, got {got}: "{said}"')
print('"not said" confidences when right:', sorted(round(o[4], 2) for o in out if o[2] == o[3] == 'not_said'))
false_facts = [o for o in out if o[2] != o[3] and o[3] != 'not_said']
print(f'{sum(o[2] == o[3] for o in out)}/{len(out)} right, {len(false_facts)} would be a false yes or no, median {statistics.median(o[5] for o in out):.2f}s')
