import os
import time
import json
import urllib.request

NODE_URL = os.getenv("NODE_URL", "http://localhost:3000/api")


class RequestLogger:
    def __init__(self, message):
        self.message = message
        self.tools_used = []
        self.status = "ok"
        self.error = ""
        self.start = time.time()

    def tool_called(self, name):
        self.tools_used.append(name)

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
        }
        try:
            data = json.dumps(entry, ensure_ascii=False).encode("utf-8")
            request = urllib.request.Request(
                f"{NODE_URL}/logs",
                data=data,
                headers={"Content-Type": "application/json", "x-admin-token": token},
                method="POST",
            )
            urllib.request.urlopen(request)
        except Exception as e:
            print("לא הצליח לשמור לוג:", e)
        return entry