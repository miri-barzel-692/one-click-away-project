import os
import time
import json
import threading
import urllib.request
from collections import defaultdict


NODE_URL = os.getenv("NODE_URL", "http://localhost:3000/api")

INPUT_COST_PER_1K = 0.0005
OUTPUT_COST_PER_1K = 0.0015

class RequestLogger:
    """עוקב אחרי קריאה חכמה אחת: זמן, כלים, סטטוס, טוקנים ועלות."""

    def __init__(self, message):
        self.message = message
        self.tools_used = []
        self.status = "ok"
        self.error = ""
        self.start = time.time()
        self.input_tokens = 0
        self.output_tokens = 0

    def tool_called(self, name):
        self.tools_used.append(name)

    def add_usage(self, usage):
        """מצטבר ספירת טוקנים מתשובת ה-AI (נקרא בכל סבב של הלולאה)."""
        if not usage:
            return
        self.input_tokens += getattr(usage, "input_tokens", 0) or 0
        self.output_tokens += getattr(usage, "output_tokens", 0) or 0

    @property
    def cost_usd(self):
        """עלות משוערת לפי מספר הטוקנים."""
        return round(
            self.input_tokens / 1000 * INPUT_COST_PER_1K
            + self.output_tokens / 1000 * OUTPUT_COST_PER_1K,
            6,
        )

    def fail(self, error):
        self.status = "error"
        self.error = str(error)

        def save(self, token=""):
        duration = round(time.time() - self.start, 3)
        entry = {
            "message": self.message,
            "toolsUsed": self.tools_used,
            "status": self.status,
            "error": self.error,
            "durationSeconds": duration,
            "inputTokens": self.input_tokens,
            "outputTokens": self.output_tokens,
            "costUsd": self.cost_usd,
        }
        # שולחים ברקע, כדי שהתשובה למשתמשת לא תחכה לשמירת הלוג
        threading.Thread(target=self._send, args=(entry, token), daemon=True).start()
        return entry

    def _send(self, entry, token):
        try:
            data = json.dumps(entry, ensure_ascii=False).encode("utf-8")
            request = urllib.request.Request(
                f"{NODE_URL}/logs",
                data=data,
                headers={"Content-Type": "application/json", "x-admin-token": token},
                method="POST",
            )
            urllib.request.urlopen(request, timeout=60)
        except Exception as e:
            print("לא הצליח לשמור לוג:", e)

class UsageLimiter:
    """מגביל שימוש לכל משתמש: מקסימום בקשות בתוך חלון זמן."""

    def __init__(self, max_requests=20, window_seconds=3600):
        self.max_requests = max_requests
        self.window = window_seconds
        self.hits = defaultdict(list)  # מפתח משתמש -> רשימת זמני בקשות

    def allowed(self, user_key):
        now = time.time()
        recent = [t for t in self.hits[user_key] if now - t < self.window]
        self.hits[user_key] = recent
        if len(recent) >= self.max_requests:
            return False
        recent.append(now)
        return True