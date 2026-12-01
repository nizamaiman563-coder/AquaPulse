"""Thread-safe, read-only subscriber; no Streamlit calls on the network thread."""
from collections import deque
from datetime import datetime, timezone
from threading import Lock
import json, ssl, uuid
import paho.mqtt.client as mqtt
from telemetry import validate, age_seconds


def decode_message(payload):
    if len(payload) > 2048: raise ValueError("oversized message")
    raw = json.loads(payload)
    if not isinstance(raw, dict): raise ValueError("invalid payload")
    ts = raw.get("ts_ms")
    if isinstance(ts, bool) or not isinstance(ts, int): raise ValueError("invalid device timestamp")
    timestamp = datetime.fromtimestamp(ts/1000, timezone.utc).isoformat()
    sample = validate(raw, timestamp)
    if age_seconds(sample) < -5: raise ValueError("device clock ahead")
    return sample


class Subscriber:
    def __init__(self, host, port, username, password, topic, ca_pem):
        self.topic = topic
        self.lock = Lock()
        self.rows = deque(maxlen=320)
        self.status = "Connecting to broker"
        self.connected = False
        self.client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2,
            client_id="aquapulse-view-" + uuid.uuid4().hex[:12], protocol=mqtt.MQTTv311)
        self.client.username_pw_set(username, password)
        context = ssl.create_default_context(cadata=ca_pem)
        self.client.tls_set_context(context)
        self.client.on_connect = self.on_connect
        self.client.on_subscribe = self.on_subscribe
        self.client.on_disconnect = self.on_disconnect
        self.client.on_connect_fail = self.on_connect_fail
        self.client.on_message = self.on_message
        self.client.reconnect_delay_set(min_delay=1,max_delay=30)
        self.client.connect_async(host, port, keepalive=30)
        self.client.loop_start()

    def update(self, status, connected=False):
        with self.lock:
            self.status, self.connected = status, connected

    def on_connect(self, client, userdata, flags, reason_code, properties):
        if reason_code.is_failure:
            self.update("Broker rejected connection: " + str(reason_code)); return
        self.update("Connected; subscribing")
        result, _ = client.subscribe(self.topic, qos=0)
        if result != mqtt.MQTT_ERR_SUCCESS: self.update("Subscribe request failed")

    def on_subscribe(self, client, userdata, mid, reason_codes, properties):
        if not reason_codes or any(r.is_failure for r in reason_codes): self.update("Subscription denied")
        else: self.update("Subscribed; waiting for telemetry", True)

    def on_disconnect(self, client, userdata, flags, reason_code, properties):
        self.update("Broker offline; reconnecting")

    def on_connect_fail(self, client, userdata):
        self.update("Broker/TLS unreachable; retrying")

    def on_message(self, client, userdata, msg):
        if msg.topic != self.topic: return
        try: sample = decode_message(msg.payload)
        except (ValueError, TypeError, KeyError, OverflowError, OSError): return
        with self.lock:
            if self.rows and sample["timestamp"] <= self.rows[-1]["timestamp"]:
                return
            self.rows.append(sample)
            self.status = "MQTT telemetry received"

    def snapshot(self):
        with self.lock:
            return list(self.rows), self.status, self.connected

    def close(self):
        self.client.disconnect()
        self.client.loop_stop()
