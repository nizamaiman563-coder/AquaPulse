"""Shared validation and cloud format. No actuator commands are accepted from the cloud."""
from datetime import datetime, timezone
import math

STATES = {'READY','STARTING','NORMAL','LOW_FLOW_PENDING','LOW_FLOW','LOW_TANK_LEVEL','SENSOR_FAULT'}
FIELDS = ('level','flow','volume_l','state','valve_command','normal_pct','isolation_s','distance_cm')

def utcnow():
    return datetime.now(timezone.utc).isoformat()

def number(value, lo=0, hi=float('inf'), nullable=False):
    if value is None or value == '':
        if nullable: return None
        raise ValueError('missing numeric field')
    if isinstance(value, bool): raise ValueError('boolean not numeric')
    n = float(value)
    if not math.isfinite(n) or not lo <= n <= hi: raise ValueError('invalid numeric field')
    return n

def validate(raw, timestamp=None):
    if raw.get('state') not in STATES or raw.get('valve_command') not in ('OPEN','CLOSED'):
        raise ValueError('invalid state or command')
    result = {'level':number(raw.get('level'),0,100,True),
              'flow':number(raw.get('flow')), 'volume_l':number(raw.get('volume_l')),
              'state':raw['state'], 'valve_command':raw['valve_command'],
              'normal_pct':number(raw.get('normal_pct'),0,100),
              'isolation_s':number(raw.get('isolation_s')),
              'distance_cm':number(raw.get('distance_cm'),2,400,True)}
    ts = timestamp or raw.get('timestamp') or utcnow()
    dt = datetime.fromisoformat(ts.replace('Z','+00:00'))
    if dt.tzinfo is None: raise ValueError('timestamp lacks timezone')
    result['timestamp'] = dt.astimezone(timezone.utc).isoformat()
    return result

def encode_fields(sample):
    return {f'field{i}': ('' if sample[key] is None else sample[key]) for i,key in enumerate(FIELDS,1)}

def decode_feed(feed):
    return validate({key:feed.get(f'field{i}') for i,key in enumerate(FIELDS,1)}, feed['created_at'])

def age_seconds(sample):
    dt=datetime.fromisoformat(sample['timestamp'])
    return (datetime.now(timezone.utc)-dt).total_seconds()
