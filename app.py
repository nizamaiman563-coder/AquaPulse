"""AquaPulse dual-mode Streamlit dashboard. Cloud credentials never enter HTML."""
from pathlib import Path
import json
import requests
import streamlit as st
import streamlit.components.v1 as components
from telemetry import decode_feed, age_seconds
from mqtt_live import Subscriber

BASE=Path(__file__).resolve().parent
HTML=(BASE/'aquapulse_dashboard.html').read_text(encoding='utf-8')
ACTUAL=(BASE/'actual.js').read_text(encoding='utf-8')
st.set_page_config(page_title='AquaPulse | Pipeline Intelligence',page_icon='💧',layout='wide',initial_sidebar_state='collapsed')
st.markdown('''<style>
html,body,[data-testid="stApp"],[data-testid="stAppViewContainer"],[data-testid="stMain"]{background:#041426!important;color:#eaf5ff!important}
[data-testid="stMainBlockContainer"],.block-container{max-width:100%!important;padding:1rem 1rem 0!important}
[data-testid="stHeader"],[data-testid="stToolbar"],footer{display:none!important}
</style>''',unsafe_allow_html=True)

@st.cache_data(ttl=5,show_spinner=False)
def cloud_read(channel,key):
    response=requests.get(f'https://api.thingspeak.com/channels/{int(channel)}/feeds.json',params={'api_key':key,'results':320},timeout=8)
    response.raise_for_status()
    records=[]
    for item in response.json().get('feeds',[]):
        try: records.append(decode_feed(item))
        except (ValueError,TypeError,KeyError): pass
    return sorted(records,key=lambda r:r['timestamp'])

def cloud_config():
    try:
        s=st.secrets['thingspeak']; return str(s['channel_id']),str(s['read_api_key'])
    except (FileNotFoundError,KeyError,TypeError): return None

def hardware_html(rows,source,page,note,connected=True):
    fresh=bool(connected and rows and -5<=age_seconds(rows[-1])<=(60 if source=="ThingSpeak history" else 10))
    if not fresh and rows: note+=' · last sample stale'
    if not rows: note+=' · waiting for data'
    # Strict validation and JSON escaping: do not inject user strings as executable HTML.
    payload=json.dumps({'rows':rows,'fresh':fresh,'cloud':source=='ThingSpeak history','page':page,'note':note},allow_nan=False).replace('<','\\u003c')
    return HTML.split('<script>',1)[0]+'<script>window.AQUAPULSE_DATA='+payload+';\n'+ACTUAL+'</script></body></html>'

@st.cache_resource(show_spinner=False)
def mqtt_subscriber(host,port,user,password,topic,ca):
    return Subscriber(host,port,user,password,topic,ca)


def mqtt_config():
    s=st.secrets['mqtt']
    return (str(s['host']),int(s.get('port',8883)),str(s['username']),
            str(s['password']),str(s['topic']),str(s['ca_pem']))

mode=st.radio('AquaPulse V6 data source',['Simulation','Real-time MQTT','ThingSpeak history'],index=1,horizontal=True)
if mode=='Simulation':
    components.html(HTML,height=955,scrolling=True)
else:
    page=st.radio('Hardware view',['Overview','Performance Analysis','Fault status'],horizontal=True)
    page_id={'Overview':'overview','Performance Analysis':'analysis','Fault status':'lab'}[page]
    @st.fragment(run_every=1 if mode=='Real-time MQTT' else 5)
    def live_view():
        rows=[]; connected=False; note='Waiting for data'
        if mode=='Real-time MQTT':
            try:
                sub=mqtt_subscriber(*mqtt_config())
                rows,status,connected=sub.snapshot()
                note='ESP32 · MQTT · '+status
            except (FileNotFoundError,KeyError,TypeError,ValueError,OSError):
                note='MQTT configuration missing or invalid'; st.info('Check [mqtt] secrets, including the broker CA certificate.')
        else:
            try:
                cfg=cloud_config()
                if cfg: rows=cloud_read(*cfg); connected=True; note='ThingSpeak historical samples · slower updates'
                else: note='ThingSpeak not configured'; st.info('Optional: configure [thingspeak] secrets.')
            except (requests.RequestException,ValueError,TypeError,OSError,KeyError):
                note='ThingSpeak read failed'; st.warning('Historical telemetry unavailable.')
        components.html(hardware_html(rows,mode,page_id,note,connected),height=955,scrolling=True)
    live_view()
