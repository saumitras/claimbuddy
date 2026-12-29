"""Place one test call to the first number in TEST_PHONE_NUMBERS, then wait for the transcript."""
import json, sys, time
sys.path.insert(0, 'scripts')
from sarvam_voice import api, ENV, ORG, WS

APP, VERSION = ENV['SARVAM_DESK_APP_ID'], 1
CONNECTION, FROM = ENV['SARVAM_CONNECTION_ID'], ENV['SARVAM_FROM_NUMBER']
to = ENV['TEST_PHONE_NUMBERS'].split(',')[0].strip()

status, out = api('POST', f'https://apps.sarvam.ai/api/outbounds/v1/orgs/{ORG}/workspaces/{WS}/outbounds', {
    'app_config': {'app_id': APP, 'app_version': VERSION,
                   'connection_config': {'connection_id': CONNECTION, 'agent_phone_number': FROM}},
    'user_config': {'user_phone_number': to}})
print('call request:', status, json.dumps(out)[:400])
