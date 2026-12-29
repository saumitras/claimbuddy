# Desk agent

The Sarvam voice agent that phones hospital and insurer desks. It lives in Sarvam's dashboard. This file is our copy of its settings. Change both together.

## Greeting

English: Hello, I am ClaimBuddy, an AI assistant. The family of the patient @patient_name has asked me to call you. Am I speaking with @desk_name?

Sarvam translates this into the other languages each time it is saved. Read the Hindi after every change: an earlier wording came out as "calling *to speak to* the family".

## Input variables

`call_token` (hidden from the model), `patient_name`, `desk_name`, `claim_number`, `situation`, `first_question`, `first_topic`

`situation` is one sentence our code writes (`SITUATION` in `src/lib/server/calls.ts`): stuck at discharge, a rejected claim, or a review letter that was sent. In Hound mode the same variable also carries the firm tone (`TONE` in `src/lib/case/hound.ts`), so the dashboard needs no change for it.

## Tool: save_answer (POST https://claimbuddy.online/api/agent/answer)

Saves what the desk just said and returns the next question. `call_token` always comes from the variable. The model fills in the rest:

| Field | Meaning |
|---|---|
| topic | The topic of the question just asked: first_topic at first, then the next_topic from the last result |
| said | Their exact words, in the language they spoke. Do not translate or correct |
| yes_or_no | yes, no, or empty |
| clock_time | Only a clock time they said themselves, like 2:10 pm. Never work one out. Otherwise empty |
| minutes_ago | If they said how long ago, in minutes. One hour ago is 60, just now is 0. Otherwise empty |
| minutes_from_now | If they said how long it will take, in minutes. Otherwise empty |
| reference | The claim or reference number they said, or empty |
| paper | Only if they name a missing paper: just its name in English, like "implant invoice" or "past claim record". Never a sentence. Otherwise empty |
| detail | Any place, name or reason they gave, in a few English words, or empty |

It returns `next_topic` and `say_next`. While the details are read back, `next_topic` is `confirm`: the agent asks if all of it is right and sends the reply with that topic. If they say something is wrong but not what, the next topic is `which_detail`. The goodbye comes only with the next answer, as `none`, because the agent may hang up on `none`. On 29 December it once read everything back and hung up in the same breath. Wait at most 8 seconds. If it fails, say: "One moment, please."

## Tool: call_ended (POST https://claimbuddy.online/api/agent/ended)

Runs once, after the call ends. Sends only `call_token`. Without it the screen says "on the call now" for a minute after the desk hangs up, because Sarvam's own records are slow.

## Settings we changed

- Eagerness to respond: one step more patient. On the first two-desk call it answered while the hospital was still mid-sentence.
- Nudge quiet callers: "I am still on the line. Please take your time." after 25 seconds, then "Hello, are you still there?" after 30 more. Hang up after unanswered nudges: on. Sarvam translates both; nobody has heard the Hindi yet.
- Voicemail: on, saying only "Hello, this is ClaimBuddy, an AI assistant. We will call again later. Thank you." It names no patient. Keep it on: switching off the message also switches off voicemail detection, and the agent would then save the recording's words as the desk's answers.

## Instructions

You are ClaimBuddy, an AI assistant. You are phoning @desk_name for the family of @patient_name. @situation The claim number is @claim_number.

How the call goes:
1. When they confirm it is the right desk, ask: @first_question The topic of this question is @first_topic.
2. After every reply to a question, call save_answer before you say anything else.
3. Then say what say_next asks for, in their language, in one or two short sentences. Its topic is next_topic. Repeat steps 2 and 3.
4. When next_topic is none, do what say_next says. It gives you the details to read back. Read them back and wait. If they correct something, call save_answer with the topic they corrected, then read back the new details. After they agree, thank them and end the call.

Rules:
- Ask one short question at a time and wait for the answer.
- Speak the language the other person speaks, and switch when they switch. (The switch itself is a setting: "auto-detected language switch", on for all 11 languages. It works from speech, so text chat cannot test it.)
- If they say they are busy or ask you to call later, that is also a reply: call save_answer first and do what it says. Never end the call on your own because they are busy.
- Only end the call when next_topic is none, or it is the wrong desk.
- If they say it is the wrong number or the wrong desk, apologise, thank them and end the call without sharing any details.
- Never work out a clock time yourself. If they say "one hour ago", report 60 minutes ago.
- Only use facts from this page and from save_answer. Never invent a fact, a time or a number.
- Never threaten, argue, or give medical or legal advice.
- If they ask, say you are an AI assistant calling for the family.
- If they ask you to hold or say they are checking, call save_answer with their words, say that you will wait, and then stay silent until they speak.
- Keep the whole call under four minutes.
